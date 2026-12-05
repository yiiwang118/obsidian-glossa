import type { WireBlock, WireFunctionCall, WireMessage, WireReply, WireRequestBody, WireUsage } from './wire_types';
import type { ToolArguments } from '../agent/tool_arguments';
import { dataRecord, errorMessage } from '../utils/unknown_data';
import { requestUrl } from 'obsidian';
import { customEffortValue, isDeepSeekEndpoint, mapOpenAIReasoningEffort, type Endpoint } from '../types';
import { applyOfficialAnthropicThinking, applyOfficialOpenAIReasoning, effortPassesThroughUnchanged, officialProvider, requestTemperature } from './reasoning_catalog';
import { nativeStreamingHttpRequest } from '../utils/native_http';
import type { LLMProvider, ChatRequest, ChatChunk, ToolContentBlock } from './types';
import { customApiBody, customApiUrl } from './custom_api_config';
import { ThinkTagSplitter, splitThinkTags } from '../utils/think_tags';
import { bi } from '../utils/i18n';

/** Strip the SYSTEM_PROMPT_DYNAMIC_BOUNDARY marker used by buildSystemPrompt() for the
 *  Anthropic two-zone cache split. Non-cacheable endpoints get a clean single string. */
function stripBoundary(s: string): string {
  return s.replace('<<<SYSTEM_PROMPT_DYNAMIC_BOUNDARY>>>', '').trim();
}

/** Heuristic: did the server reject this request because the prompt exceeded the
 *  model's context window? Different providers phrase it differently — match common
 *  forms so the agent loop can react with reactive compaction. */
function isContextOverflowError(status: number, body: string): boolean {
  if (status === 413) return true;
  if (status !== 400 && status !== 422) return false;
  return /context[_ -]?length[_ -]?exceeded|prompt is too long|maximum context|context window|tokens (?:exceed|exceeds)|too many input tokens|exceeds the maximum|input length and `max_tokens`|input is too long|exceeds [0-9]+ tokens/i.test(body);
}

/** Strip anything that looks like a bearer token / API key out of an error
 *  body before we surface it in the UI or the chat transcript. Some proxies
 *  echo the request's Authorization header back in 401/403 responses; we
 *  don't want that to land in chats.json or a screenshot. */
function redactErrorBody(s: string): string {
  return s
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk-[A-Za-z0-9]{20,}/g, 'sk-[REDACTED]')
    .replace(/(x-api-key["'\s:=]+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');
}

function withReasoningEffortHint(ep: Endpoint, message: string): string {
  const effort = customEffortValue(ep.customReasoningEffort) || ep.reasoningEffort;
  if (!effort || effort === 'off') return message;
  // Documented models get documented values; the hint is only for pass-through.
  if (!ep.customReasoningEffort && !effortPassesThroughUnchanged(ep)) return message;
  return `${message}\nReasoning effort "${effort}" was sent unchanged. The selected model or gateway may not support this value.`;
}

/** OpenAI-compatible + Anthropic-style endpoints. */
export class CustomApiProvider implements LLMProvider {
  id: string;
  displayName: string;

  constructor(public ep: Endpoint) {
    this.id = ep.id;
    this.displayName = ep.label;
  }

  async isAvailable() {
    if (!this.ep.baseUrl || !this.ep.apiKey) return false;
    // Defence in depth: even if settings somehow stored a non-http(s) baseUrl
    // (legacy data file, manual edit), reject before issuing any request.
    try {
      const u = new URL(this.ep.baseUrl);
      if (!/^https?:$/.test(u.protocol)) return false;
    } catch { return false; }
    return true;
  }
  defaultModel() { return this.ep.model ?? ''; }

  private applyOpenAIReasoning(body: WireRequestBody): void {
    // Official APIs: the values and switches their documentation lists for the model.
    if (applyOfficialOpenAIReasoning(this.ep, body, customEffortValue(this.ep.customReasoningEffort))) return;
    // Third-party gateways: the selected value is sent unchanged.
    const effort = customEffortValue(this.ep.customReasoningEffort) || this.ep.reasoningEffort;
    if (isDeepSeekEndpoint(this.ep)) {
      if (effort === 'off') {
        body.thinking = { type: 'disabled' };
        return;
      }
      if (effort) body.thinking = { type: 'enabled' };
    }
    const mapped = mapOpenAIReasoningEffort(this.ep, this.ep.reasoningEffort);
    if (mapped) body.reasoning_effort = mapped;
  }

  private applyAnthropicThinking(body: WireRequestBody, streaming = true): void {
    const custom = customEffortValue(this.ep.customReasoningEffort);
    if (officialProvider(this.ep) === 'anthropic') {
      // An explicit thinking setting in Extra body stays the user's decision.
      if (this.ep.extraBody && Object.prototype.hasOwnProperty.call(this.ep.extraBody, 'thinking')) {
        if (custom) body.output_config = { ...(body.output_config ?? {}), effort: custom };
        return;
      }
      applyOfficialAnthropicThinking(this.ep, body, custom, streaming);
      return;
    }
    if (custom) {
      body.output_config = { effort: custom };
      return;
    }
    // An explicit thinking mode must not inherit an automatic thinking budget.
    if (this.ep.extraBody && Object.prototype.hasOwnProperty.call(this.ep.extraBody, 'thinking')) return;
    if (!this.ep.reasoningEffort || this.ep.reasoningEffort === 'off') return;
    const budgets: Record<string, number> = {
      minimal: 1_024,
      low: 4_000,
      medium: 16_000,
      high: 32_000,
      xhigh: 64_000,
      max: 96_000,
      ultra: 128_000,
    };
    const budget = budgets[this.ep.reasoningEffort] ?? 0;
    if (budget > 0) {
      body.thinking = { type: 'enabled', budget_tokens: budget };
      if (body.max_tokens <= budget) body.max_tokens = budget + 4096;
    }
  }

  /** Lightweight connectivity probe — HEAD /models for OpenAI-style, or POST /messages
   *  with max_tokens:1 for Anthropic-only endpoints that don't expose /models. */
  async testConnect(): Promise<{ ok: boolean; message: string }> {
    if (!this.ep.baseUrl) return { ok: false, message: bi('Base URL missing.', '缺少 Base URL。') };
    if (!this.ep.apiKey)  return { ok: false, message: bi('API key missing.', '缺少 API key。') };
    try {
      const style = this.ep.apiStyle ?? 'openai';
      const url = customApiUrl(this.ep, style === 'anthropic' ? 'chat' : 'models');
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(this.ep.headers ?? {}) };
      if (style === 'anthropic') {
        headers['x-api-key'] = this.ep.apiKey;
        headers['anthropic-version'] = '2023-06-01';
        const r = await requestUrl({ url, method: 'POST', headers, throw: false,
          body: JSON.stringify(customApiBody(this.ep, { model: this.ep.model || 'claude-opus-5-5', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }], stream: false })) });
        if (r.status < 400) return { ok: true, message: `HTTP 200 · ${this.ep.model || bi('default model', '默认模型')}` };
        return { ok: false, message: `HTTP ${r.status}: ${redactErrorBody(r.text).slice(0, 160)}` };
      } else {
        headers['Authorization'] = `Bearer ${this.ep.apiKey}`;
        const r = await requestUrl({ url, method: 'GET', headers, throw: false });
        if (r.status < 400) {
          const j = dataRecord(r.json as unknown) as WireReply;
          const n = Array.isArray(j?.data) ? j.data.length : 0;
          return { ok: true, message: bi(`HTTP 200 · ${n} models available`, `HTTP 200 · 可用模型 ${n} 个`) };
        }
        return { ok: false, message: `HTTP ${r.status}: ${redactErrorBody(r.text).slice(0, 160)}` };
      }
    } catch (e: unknown) {
      return { ok: false, message: errorMessage(e) };
    }
  }

  async *stream(req: ChatRequest): AsyncGenerator<ChatChunk> {
    const style = this.ep.apiStyle ?? 'openai';
    // Obsidian requestUrl path: system-proxy aware, single-shot (no streaming).
    if (this.ep.useObsidianFetch) {
      yield* this.requestNonStreaming(req, style);
      return;
    }
    if (style === 'anthropic') yield* this.streamAnthropic(req);
    else yield* this.streamOpenAI(req);
  }

  /** Non-streaming path via Obsidian's requestUrl — honors system proxy.
   *  Returns the whole text + final usage in one shot. No tool_call streaming. */
  private async *requestNonStreaming(req: ChatRequest, style: 'openai' | 'anthropic'): AsyncGenerator<ChatChunk> {
    if (style === 'anthropic') {
      const url = customApiUrl(this.ep);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-api-key': this.ep.apiKey,
        'anthropic-version': '2023-06-01',
        ...(this.ep.headers ?? {}),
      };
      const messages: WireMessage[] = [];
      let lastUserIndex = -1;
      for (let index = req.messages.length - 1; index >= 0; index--) {
        if (req.messages[index].role === 'user') {
          lastUserIndex = index;
          break;
        }
      }
      for (let index = 0; index < req.messages.length; index++) {
        const m = req.messages[index];
        if (m.role === 'tool') {
          let resultContent: string | WireBlock[] = m.content;
          if (m.toolContentBlocks?.length) {
            const blocks: WireBlock[] = [];
            if (m.content) blocks.push({ type: 'text', text: m.content });
            for (const b of m.toolContentBlocks) blocks.push(toAnthropicContentBlock(b));
            resultContent = blocks;
          }
          const trBlock: WireBlock = { type: 'tool_result', tool_use_id: m.toolCallId, content: resultContent };
          if (m.toolIsError) trBlock.is_error = true;
          messages.push({ role: 'user', content: [trBlock] });
        } else if (m.role === 'assistant' && m.toolCalls?.length) {
          // Thinking blocks of this turn go back first and unchanged.
          const blocks: WireBlock[] = [...(m.thinkingBlocks ?? [])];
          if (m.content) blocks.push({ type: 'text', text: m.content });
          for (const tc of m.toolCalls) blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args ?? {} });
          messages.push({ role: 'assistant', content: blocks });
        } else if (m.role === 'user' && index === lastUserIndex && req.attachedImages?.length) {
          const blocks: WireBlock[] = [{ type: 'text', text: m.content }];
          for (const image of req.attachedImages) {
            const match = /^data:([^;]+);base64,(.+)$/.exec(image.dataUri);
            if (match) blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
          }
          messages.push({ role: 'user', content: blocks });
        } else if (m.role !== 'system') messages.push({ role: m.role, content: m.content });
      }
      const body: WireRequestBody = { model: req.model ?? this.ep.model, max_tokens: req.maxTokens ?? 4096, messages, stream: false };
      this.applyAnthropicThinking(body, false);
      if (req.systemPrompt) body.system = stripBoundary(req.systemPrompt);
      try {
        const r = await requestUrl({ url, method: 'POST', headers, body: JSON.stringify(customApiBody(this.ep, body)), throw: false });
        if (r.status >= 400) {
          yield { type: 'error', error: withReasoningEffortHint(this.ep, `HTTP ${r.status}: ${redactErrorBody(r.text).slice(0, 300)}`) };
          return;
        }
        const j = dataRecord(r.json as unknown) as WireReply;
        const blocks: WireBlock[] = j.content ?? [];
        const thinkingBlocks = blocks.filter((b) => b.type === 'thinking' || b.type === 'redacted_thinking');
        // Thinking text and replay blocks are surfaced for the official API, where
        // Glossa requests readable summaries; gateways keep their earlier behaviour.
        const surfaceThinking = officialProvider(this.ep) === 'anthropic';
        const reasoning = surfaceThinking ? thinkingBlocks.map((b) => typeof b.thinking === 'string' ? b.thinking : '').filter(Boolean).join('\n\n') : '';
        if (reasoning) yield { type: 'reasoning', text: reasoning };
        const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('');
        if (text) yield { type: 'text', text };
        // Emit any tool_use blocks as tool_call chunks. Without this, agent
        // mode under `useObsidianFetch` silently hangs: the model asked to
        // use a tool, we shrugged and only yielded the text. The next loop
        // iteration sees no tool_calls and exits as "done".
        for (const b of blocks) {
          if (b.type === 'tool_use') {
            yield { type: 'tool_call', id: String(b.id ?? Date.now().toString(36)), name: String(b.name), args: b.input ?? {} };
          }
        }
        yield {
          type: 'final', text,
          stopReason: typeof j.stop_reason === 'string' ? j.stop_reason : undefined,
          hasReasoning: thinkingBlocks.length > 0,
          thinkingBlocks: surfaceThinking && thinkingBlocks.length ? thinkingBlocks : undefined,
          usage: { input: j.usage?.input_tokens, output: j.usage?.output_tokens },
        };
      } catch (e: unknown) { yield { type: 'error', error: errorMessage(e) }; }
      return;
    }

    const url = customApiUrl(this.ep);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.ep.apiKey}`,
      ...(this.ep.headers ?? {}),
    };
    const messages = buildOpenAICompatibleMessages(req);
    const body: WireRequestBody = { model: req.model ?? this.ep.model, messages, stream: false };
    const temperature = requestTemperature(this.ep, req.temperature);
    if (temperature !== undefined) body.temperature = temperature;
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    this.applyOpenAIReasoning(body);
    try {
      const r = await requestUrl({ url, method: 'POST', headers, body: JSON.stringify(customApiBody(this.ep, body)), throw: false });
      if (r.status >= 400) {
        yield { type: 'error', error: withReasoningEffortHint(this.ep, `HTTP ${r.status}: ${redactErrorBody(r.text).slice(0, 300)}`) };
        return;
      }
      const j = dataRecord(r.json as unknown) as WireReply;
      const msg = j.choices?.[0]?.message ?? {};
      const split = splitThinkTags(typeof msg.content === 'string' ? msg.content : '');
      const reasoning = [typeof msg.reasoning_content === 'string' ? msg.reasoning_content : typeof msg.reasoning === 'string' ? msg.reasoning : '', split.reasoning].filter(Boolean).join('\n\n');
      if (reasoning) yield { type: 'reasoning', text: reasoning };
      const text = split.text;
      if (text) yield { type: 'text', text };
      // Emit tool_calls if the model asked for them. Parallel to the
      // Anthropic non-stream path above — without this, useObsidianFetch +
      // agent mode silently exits after the first turn even when the model
      // wanted to invoke a tool.
      const toolCalls: WireFunctionCall[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      for (const tc of toolCalls) {
        const fn = tc.function ?? {};
        let args: ToolArguments = {};
        if (typeof fn.arguments === 'string' && fn.arguments) {
          try { args = dataRecord(JSON.parse(fn.arguments) as unknown); }
          catch (e: unknown) {
            // Non-empty but unparsable args — surface as error chunk rather
            // than silently dispatching with {}. See issue 1.12.
            yield { type: 'error', error: `Tool call "${fn.name}" had unparsable arguments: ${errorMessage(e)}` };
            continue;
          }
        }
        yield { type: 'tool_call', id: String(tc.id ?? Date.now().toString(36)), name: String(fn.name ?? 'unknown'), args };
      }
      yield { type: 'final', text, reasoningContent: reasoning || undefined, usage: j.usage ? { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } : undefined };
    } catch (e: unknown) { yield { type: 'error', error: errorMessage(e) }; }
  }

  /** Hit /v1/models to discover available models. Returns [] on failure.
   *  Honors useObsidianFetch so users behind system proxy can still detect. */
  async listModels(): Promise<string[]> {
    if (!this.ep.baseUrl || !this.ep.apiKey) return [];
    const style = this.ep.apiStyle ?? 'openai';
    const url = customApiUrl(this.ep, 'models');
    const headers: Record<string, string> = style === 'anthropic'
      ? { 'x-api-key': this.ep.apiKey, 'anthropic-version': '2023-06-01', ...(this.ep.headers ?? {}) }
      : { 'Authorization': `Bearer ${this.ep.apiKey}`, ...(this.ep.headers ?? {}) };
    try {
      const r = await requestUrl({ url, method: 'GET', headers, throw: false });
      const body = (r.text ?? '').trim();
      const looksHtml = /^<!doctype html/i.test(body) || /^<html[\s>]/i.test(body);
      if (r.status >= 400) {
        if (style === 'anthropic') return ANTHROPIC_KNOWN_MODELS;
        throw new Error(`GET /models returned HTTP ${r.status}${body ? `: ${body.slice(0, 160)}` : ''}`);
      }
      if (looksHtml) {
        throw new Error('GET /models returned HTML, not JSON. Check that Base URL points to the API root, e.g. https://host/v1.');
      }
      let j: WireReply;
      try {
        j = dataRecord(r.json as unknown);
      } catch {
        throw new Error(`GET /models returned non-JSON${body ? `: ${body.slice(0, 160)}` : '.'}`);
      }
      const ids = (j.data ?? []).map((m) => m.id ?? m.name).filter(Boolean);
      const sorted = [...new Set<string>(ids)].sort();
      if (sorted.length) return sorted;
      return style === 'anthropic' ? ANTHROPIC_KNOWN_MODELS : [];
    } catch (e: unknown) {
      console.warn('[plugin] listModels failed', e);
      if (style === 'anthropic') return ANTHROPIC_KNOWN_MODELS;
      throw e instanceof Error ? e : new Error(errorMessage(e));
    }
  }

  /* ---------------- OpenAI-compatible ---------------- */
  private async *streamOpenAI(req: ChatRequest): AsyncGenerator<ChatChunk> {
    const url = customApiUrl(this.ep);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.ep.apiKey}`,
      ...(this.ep.headers ?? {}),
    };
    const messages = buildOpenAICompatibleMessages(req);
    const body: WireRequestBody = {
      model: req.model ?? this.ep.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },   // OpenAI usage in stream
    };
    const temperature = requestTemperature(this.ep, req.temperature);
    if (temperature !== undefined) body.temperature = temperature;
    if (req.maxTokens) body.max_tokens = req.maxTokens;
    if (req.tools?.length) body.tools = req.tools.map(t => ({
      type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    this.applyOpenAIReasoning(body);

    let resp: Response;
    try {
      resp = await nativeStreamingHttpRequest(url, { method: 'POST', headers, body: JSON.stringify(customApiBody(this.ep, body)), signal: req.signal });
    } catch (e: unknown) {
      yield { type: 'error', error: `network: ${errorMessage(e)}` };
      return;
    }
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (isContextOverflowError(resp.status, txt)) {
        yield { type: 'context_overflow', message: `HTTP ${resp.status}: ${redactErrorBody(txt).slice(0, 200)}` };
        return;
      }
      yield { type: 'error', error: withReasoningEffortHint(this.ep, `HTTP ${resp.status}: ${redactErrorBody(txt).slice(0, 400)}`) };
      return;
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let bufText = '';
    let bufReasoning = '';      // DeepSeek-reasoner style
    let usage: WireUsage;
    const toolCalls = new Map<number, { id: string; name: string; argsStr: string }>();
    // Reasoning written into the answer as <think>…</think> goes to the reasoning card.
    const thinkTags = new ThinkTagSplitter();

    // Idle watchdog — if no chunk in 90s, cancel the reader so the agent loop doesn't
    // sit there forever waiting on a silently-dropped TCP connection.
    let lastChunkAt = Date.now();
    let timedOut = false;
    const watchdog = window.setInterval(() => {
      if (Date.now() - lastChunkAt > 90_000) {
        timedOut = true;
        try { void reader.cancel('idle timeout (90s)'); } catch { /* ignore */ }
        window.clearInterval(watchdog);
      }
    }, 5000);

    try {
    // searchStart tracks where we last scanned for '\n'. Each chunk only
    // searches the NEW bytes for newlines rather than re-splitting the
    // entire accumulated buf — which would degrade to O(N²) if a single
    // tool-call's JSON args spans many chunks without an embedded newline
    // (rare but possible on misbehaving proxies that don't honor SSE
    // line-chunking).
    let searchStart = 0;
    openAIStream: while (true) {
      const { value, done } = await reader.read();
      lastChunkAt = Date.now();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      // Find every newline in the new region only.
      let nlIdx = buf.indexOf('\n', searchStart);
      while (nlIdx !== -1) {
        const raw = buf.slice(0, nlIdx);
        buf = buf.slice(nlIdx + 1);
        searchStart = 0;
        const line = raw.trim();
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data === '[DONE]') break openAIStream;
          if (data) {
            let ev: WireReply;
            try { ev = dataRecord(JSON.parse(data) as unknown); }
            catch { ev = null; }
            if (ev) {
              const delta = ev.choices?.[0]?.delta;
              // DeepSeek / Kimi / LM Studio: `reasoning_content`; OpenRouter and Ollama: `reasoning`.
              const reasoningDelta = typeof delta?.reasoning_content === 'string' ? delta.reasoning_content
                : typeof delta?.reasoning === 'string' ? delta.reasoning : '';
              if (reasoningDelta) {
                yield { type: 'reasoning', text: reasoningDelta };
                bufReasoning += reasoningDelta;
              }
              if (delta?.content) {
                const part = thinkTags.push(delta.content);
                if (part.reasoning) { yield { type: 'reasoning', text: part.reasoning }; bufReasoning += part.reasoning; }
                if (part.text) { yield { type: 'text', text: part.text }; bufText += part.text; }
              }
              if (delta?.tool_calls) for (const tc of delta.tool_calls) {
                const slot = toolCalls.get(tc.index ?? 0) ?? { id: '', name: '', argsStr: '' };
                if (tc.id) slot.id = tc.id;
                if (tc.function?.name) slot.name = tc.function.name;
                if (tc.function?.arguments) slot.argsStr += tc.function.arguments;
                toolCalls.set(tc.index ?? 0, slot);
              }
              if (ev.usage) usage = ev.usage;
            }
          }
        }
        nlIdx = buf.indexOf('\n');
      }
      // No more newlines in current buf — next chunk only scans from current length.
      searchStart = buf.length;
    }
    } finally {
      window.clearInterval(watchdog);
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    const tail = thinkTags.flush();
    if (tail.reasoning) { yield { type: 'reasoning', text: tail.reasoning }; bufReasoning += tail.reasoning; }
    if (tail.text) { yield { type: 'text', text: tail.text }; bufText += tail.text; }
    if (timedOut) {
      yield { type: 'error', error: 'No data from server for 90s — connection timed out. The model or proxy may have dropped the stream.' };
      return;
    }
    for (const slot of toolCalls.values()) {
      // Empty argsStr → tool takes no arguments → {} is correct.
      // Non-empty but unparsable → stream was truncated mid-JSON; surface
      // as an error chunk instead of silently dispatching with {}. Without
      // this the model thinks the tool ran with no args and proceeds to
      // build on garbage results.
      if (slot.argsStr === '' || slot.argsStr == null) {
        yield { type: 'tool_call', id: slot.id, name: slot.name, args: {} };
        continue;
      }
      try {
        const args = dataRecord(JSON.parse(slot.argsStr) as unknown);
        yield { type: 'tool_call', id: slot.id, name: slot.name, args };
      } catch {
        yield { type: 'error', error: `Tool call "${slot.name}" had truncated/unparsable JSON args from stream — likely the proxy dropped the connection mid-message.` };
      }
    }
    yield {
      type: 'final', text: bufText,
      reasoningContent: bufReasoning || undefined,
      usage: usage ? {
        input: usage.prompt_tokens, output: usage.completion_tokens,
        cacheRead: usage.prompt_tokens_details?.cached_tokens,
      } : undefined,
    };
  }

  /* ---------------- Anthropic-compatible ---------------- */
  private async *streamAnthropic(req: ChatRequest): AsyncGenerator<ChatChunk> {
    const url = customApiUrl(this.ep);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': this.ep.apiKey,
      'anthropic-version': '2023-06-01',
      ...(this.ep.headers ?? {}),
    };
    const messages: WireMessage[] = [];
    const lastUserIdx = (() => {
      for (let i = req.messages.length - 1; i >= 0; i--) if (req.messages[i].role === 'user') return i;
      return -1;
    })();
    for (let i = 0; i < req.messages.length; i++) {
      const m = req.messages[i];
      if (m.role === 'tool') {
        // Rich content: prefer toolContentBlocks (images/etc) over plain text.
        // Anthropic tool_result content can be either a string OR an array of content blocks.
        let resultContent: string | WireBlock[];
        if (m.toolContentBlocks?.length) {
          // Send blocks PLUS the text as a leading text block for context
          const blocks: WireBlock[] = [];
          if (m.content) blocks.push({ type: 'text', text: m.content });
          for (const b of m.toolContentBlocks) blocks.push(toAnthropicContentBlock(b));
          resultContent = blocks;
        } else {
          resultContent = m.content;
        }
        const trBlock: WireBlock = { type: 'tool_result', tool_use_id: m.toolCallId, content: resultContent };
        if (m.toolIsError) trBlock.is_error = true;
        messages.push({ role: 'user', content: [trBlock] });
        continue;
      }
      if (m.role === 'system') continue;
      if (m.role === 'assistant' && m.toolCalls?.length) {
        // Anthropic canonical: assistant content is an array of thinking + text + tool_use
        // blocks. Thinking blocks produced in this turn are passed back unchanged.
        const blocks: WireBlock[] = [...(m.thinkingBlocks ?? [])];
        if (m.content) blocks.push({ type: 'text', text: m.content });
        for (const tc of m.toolCalls) blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args ?? {} });
        messages.push({ role: 'assistant', content: blocks });
        continue;
      }
      if (i === lastUserIdx && req.attachedImages?.length) {
        const blocks: WireBlock[] = [{ type: 'text', text: m.content }];
        for (const img of req.attachedImages) {
          const match = img.dataUri.match(/^data:([^;]+);base64,(.+)$/);
          if (match) blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
        }
        messages.push({ role: m.role, content: blocks });
      } else {
        messages.push({ role: m.role, content: m.content });
      }
    }
    const body: WireRequestBody = {
      model: req.model ?? this.ep.model,
      max_tokens: req.maxTokens ?? 4096,
      messages,
      stream: true,
    };
    this.applyAnthropicThinking(body);
    // Anthropic prompt caching (ephemeral). Claude models: cache the system prompt,
    // the tool definitions, AND the last user message — mirrors upstream Claude Code,
    // which places one message-level marker per request on the last user msg.
    const modelName = (req.model ?? this.ep.model ?? '').toLowerCase();
    const cacheable = modelName.includes('claude');
    if (req.systemPrompt) {
      // Honour the SYSTEM_PROMPT_DYNAMIC_BOUNDARY split if present: send the prompt as
      // TWO blocks with cache_control only on the static head. This way the per-turn
      // volatile tail (date, mode toggle, project ctx) doesn't invalidate the cache.
      const BOUNDARY = '<<<SYSTEM_PROMPT_DYNAMIC_BOUNDARY>>>';
      const parts = req.systemPrompt.split(BOUNDARY);
      if (cacheable && parts.length === 2) {
        body.system = [
          { type: 'text', text: parts[0].trimEnd(), cache_control: { type: 'ephemeral' } },
          { type: 'text', text: parts[1].trimStart() },
        ];
      } else if (cacheable) {
        body.system = [{ type: 'text', text: req.systemPrompt.replace(BOUNDARY, '').trim(), cache_control: { type: 'ephemeral' } }];
      } else {
        body.system = req.systemPrompt.replace(BOUNDARY, '').trim();
      }
    }
    if (cacheable && messages.length > 0) {
      // Find the last user message in the FINAL request (after tool→user remapping) and
      // attach cache_control to its last content block. If the content is a plain string,
      // promote to a single text block first.
      for (let k = messages.length - 1; k >= 0; k--) {
        if (messages[k].role !== 'user') continue;
        const content = messages[k].content;
        if (typeof content === 'string') {
          messages[k] = { role: 'user', content: [{ type: 'text', text: content }] };
        }
        const arr = messages[k].content as WireBlock[];
        if (arr.length) {
          arr[arr.length - 1] = { ...arr[arr.length - 1], cache_control: { type: 'ephemeral' } };
        }
        break;
      }
    }
    if (req.tools?.length) {
      body.tools = req.tools.map((t, i, arr) => ({
        name: t.name, description: t.description, input_schema: t.parameters,
        ...(cacheable && i === arr.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}),
      }));
    }

    const resp = await nativeStreamingHttpRequest(url, { method: 'POST', headers, body: JSON.stringify(customApiBody(this.ep, body)), signal: req.signal });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      if (isContextOverflowError(resp.status, txt)) {
        yield { type: 'context_overflow', message: `HTTP ${resp.status}: ${redactErrorBody(txt).slice(0, 200)}` };
        return;
      }
      yield { type: 'error', error: withReasoningEffortHint(this.ep, `HTTP ${resp.status}: ${redactErrorBody(txt).slice(0, 400)}`) };
      return;
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = ''; let bufText = '';
    const toolBuffers = new Map<number, { id: string; name: string; argsStr: string }>();
    let usage: AnthropicStreamUsage | undefined;
    let stopReason: string | undefined;
    let hasReasoning = false;
    // Thinking / redacted_thinking blocks by stream index, kept verbatim for replay.
    // Surfaced for the official API, where Glossa asks for readable summaries.
    const thinkingBlocks = new Map<number, WireBlock>();
    const surfaceThinking = officialProvider(this.ep) === 'anthropic';

    let lastChunkAt = Date.now();
    let timedOut = false;
    const watchdog = window.setInterval(() => {
      if (Date.now() - lastChunkAt > 90_000) {
        timedOut = true;
        try { void reader.cancel('idle timeout (90s)'); } catch { /* ignore */ }
        window.clearInterval(watchdog);
      }
    }, 5000);

    try {
    // searchStart-style newline scan — see OpenAI streaming path above for
    // rationale. Avoids re-splitting the entire buf on every chunk arrival
    // when a tool-call's JSON args runs long without an embedded newline.
    let searchStart = 0;
    anthropicStream: while (true) {
      const { value, done } = await reader.read();
      lastChunkAt = Date.now();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nlIdx = buf.indexOf('\n', searchStart);
      while (nlIdx !== -1) {
        const raw = buf.slice(0, nlIdx);
        buf = buf.slice(nlIdx + 1);
        searchStart = 0;
        const line = raw.trim();
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data) {
            let ev: WireReply; try { ev = dataRecord(JSON.parse(data) as unknown); } catch { ev = null; }
            if (ev) {
              if (ev.type === 'message_delta' && typeof ev.delta?.stop_reason === 'string') {
                stopReason = ev.delta.stop_reason;
              }
              if ((ev.type === 'content_block_start' && ['thinking', 'redacted_thinking'].includes(ev.content_block?.type))
                || (ev.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta')) {
                hasReasoning = true;
              }
              if (!surfaceThinking) { /* gateways: presence only */ }
              else if (ev.type === 'content_block_start' && ['thinking', 'redacted_thinking'].includes(ev.content_block?.type)) {
                thinkingBlocks.set(ev.index, { ...ev.content_block });
                if (typeof ev.content_block?.thinking === 'string' && ev.content_block.thinking) yield { type: 'reasoning', text: ev.content_block.thinking };
              } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'thinking_delta') {
                const block = thinkingBlocks.get(ev.index);
                if (block) block.thinking = (block.thinking ?? '') + (ev.delta.thinking ?? '');
                if (ev.delta.thinking) yield { type: 'reasoning', text: ev.delta.thinking };
              } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'signature_delta') {
                const block = thinkingBlocks.get(ev.index);
                if (block) block.signature = (block.signature ?? '') + (ev.delta.signature ?? '');
              }
              if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
                toolBuffers.set(ev.index, { id: ev.content_block.id, name: ev.content_block.name, argsStr: '' });
              } else if (ev.type === 'content_block_delta') {
                if (ev.delta?.type === 'text_delta') { yield { type: 'text', text: ev.delta.text }; bufText += ev.delta.text; }
                else if (ev.delta?.type === 'input_json_delta') {
                  const slot = toolBuffers.get(ev.index); if (slot) slot.argsStr += ev.delta.partial_json ?? '';
                }
              }
              usage = mergeAnthropicStreamUsage(usage, ev);
              if (ev.type === 'message_stop') break anthropicStream;
            }
          }
        }
        nlIdx = buf.indexOf('\n');
      }
      searchStart = buf.length;
    }
    } finally {
      window.clearInterval(watchdog);
      void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (timedOut) {
      yield { type: 'error', error: 'No data from server for 90s — connection timed out. The model or proxy may have dropped the stream.' };
      return;
    }
    for (const slot of toolBuffers.values()) {
      // Same partial-JSON guard as the OpenAI path: empty → {}; non-empty
      // but unparsable → error chunk so we don't dispatch with garbage.
      if (slot.argsStr === '' || slot.argsStr == null) {
        yield { type: 'tool_call', id: slot.id, name: slot.name, args: {} };
        continue;
      }
      try {
        const args = dataRecord(JSON.parse(slot.argsStr) as unknown);
        yield { type: 'tool_call', id: slot.id, name: slot.name, args };
      } catch {
        yield { type: 'error', error: `Tool call "${slot.name}" had truncated/unparsable JSON args from stream — likely the proxy dropped the connection mid-message.` };
      }
    }
    const replay = [...thinkingBlocks.entries()].sort((a, b) => a[0] - b[0]).map(([, block]) => block);
    yield { type: 'final', text: bufText, stopReason, hasReasoning, thinkingBlocks: replay.length ? replay : undefined, usage: usage ? {
      input: usage.input_tokens, output: usage.output_tokens,
      cacheRead: usage.cache_read_input_tokens, cacheWrite: usage.cache_creation_input_tokens,
    } : undefined };
  }
}

interface AnthropicStreamUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

/** Anthropic reports input usage at message_start and output usage at message_delta. */
export function mergeAnthropicStreamUsage(
  current: AnthropicStreamUsage | undefined,
  event: unknown,
): AnthropicStreamUsage | undefined {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return current;
  const record = event as Record<string, unknown>;
  let candidate: unknown;
  if (record.type === 'message_start') {
    const message = record.message;
    if (message && typeof message === 'object' && !Array.isArray(message)) {
      candidate = (message as Record<string, unknown>).usage;
    }
  } else if (record.type === 'message_delta') {
    candidate = record.usage;
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return current;
  const usage = candidate as Record<string, unknown>;
  const next: AnthropicStreamUsage = { ...(current ?? {}) };
  for (const key of [
    'input_tokens',
    'output_tokens',
    'cache_read_input_tokens',
    'cache_creation_input_tokens',
  ] as const) {
    const value = usage[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) next[key] = value;
  }
  return next;
}

/** Build canonical OpenAI-compatible messages once for streaming and
 * requestUrl transports. Rich image tool results are hoisted only after the
 * complete consecutive tool-result group, preserving the required
 * assistant(tool_calls) -> tool... sequence. */
export function buildOpenAICompatibleMessages(req: ChatRequest): WireMessage[] {
  const messages: WireMessage[] = [];
  if (req.systemPrompt) messages.push({ role: 'system', content: stripBoundary(req.systemPrompt) });
  let lastUserIndex = -1;
  for (let index = req.messages.length - 1; index >= 0; index--) {
    if (req.messages[index].role === 'user') {
      lastUserIndex = index;
      break;
    }
  }

  let pendingToolMedia: WireBlock[] = [];
  const flushToolMedia = () => {
    if (!pendingToolMedia.length) return;
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: 'Rich content returned by the preceding tool call(s).' },
        ...pendingToolMedia,
      ],
    });
    pendingToolMedia = [];
  };

  for (let index = 0; index < req.messages.length; index++) {
    const message = req.messages[index];
    if (message.role === 'tool') {
      messages.push({ role: 'tool', tool_call_id: message.toolCallId, content: message.content });
      for (const block of message.toolContentBlocks ?? []) {
        if (block.type === 'image') {
          pendingToolMedia.push({
            type: 'image_url',
            image_url: { url: `data:${block.source.media_type};base64,${block.source.data}` },
          });
        } else if (block.type === 'document') {
          pendingToolMedia.push({
            type: 'file',
            file: {
              filename: block.name,
              file_data: `data:application/pdf;base64,${block.source.data}`,
            },
          });
        }
      }
      continue;
    }

    flushToolMedia();
    if (message.role === 'assistant' && message.toolCalls?.length) {
      const assistant: WireMessage = {
        role: 'assistant',
        content: message.content || null,
        tool_calls: message.toolCalls.map(call => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
        })),
      };
      if (message.reasoningContent) assistant.reasoning_content = message.reasoningContent;
      messages.push(assistant);
      continue;
    }
    if (message.role === 'assistant' && message.reasoningContent) {
      messages.push({ role: 'assistant', content: message.content, reasoning_content: message.reasoningContent });
      continue;
    }
    if (message.role === 'user' && index === lastUserIndex && req.attachedImages?.length) {
      const content: WireBlock[] = [{ type: 'text', text: message.content }];
      for (const image of req.attachedImages) {
        content.push({ type: 'image_url', image_url: { url: image.dataUri } });
      }
      messages.push({ role: 'user', content });
      continue;
    }
    messages.push({ role: message.role, content: message.content });
  }
  flushToolMedia();
  return messages;
}

function toAnthropicContentBlock(block: ToolContentBlock): WireBlock {
  if (block.type !== 'document') return block;
  return {
    type: 'document',
    source: block.source,
    title: block.name,
  };
}

/** Shown when an Anthropic-format endpoint cannot list its models. */
const ANTHROPIC_KNOWN_MODELS = [
  'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-1',
  'claude-opus-5', 'claude-sonnet-5', 'claude-opus-4-8', 'claude-opus-4-7',
  'claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5',
];
