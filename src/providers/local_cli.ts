import { OPENCODE_CHAT_CONFIG, PI_CONTEXT_FLAGS, TextCliDecoder, textCliModels } from './text_cli';
import { Platform } from 'obsidian';
import type { CliModelInfo, Endpoint } from '../types';
import type { ChatChunk, ChatRequest, LLMProvider } from './types';
import { CliDecoder, cliArguments, cliPrompt } from './cli_protocol';
import { cliRecord, parseCliModels } from './cli_catalog';
import { CodexSessionProtocol, codexPolicyKey } from './codex_session';
import { localCliCandidates } from './cli_discovery';

/** Audited desktop boundary. No shell, installation, auth-file reads or arbitrary arguments. */
async function desktopRuntime() {
  if (!Platform.isDesktopApp) throw new Error('Local CLI requires Obsidian desktop.');
  // Obsidian exposes CommonJS require to desktop plugins. Dynamic import()
  // instead goes through Chromium's URL loader and cannot resolve Node modules.
  const childProcess = require('child_process') as typeof import('node:child_process');
  const os = require('os') as typeof import('node:os');
  const fs = require('fs') as typeof import('node:fs');
  const processApi = require('process') as typeof import('node:process');
  const home = os.homedir();
  const env = { ...processApi.env, PATH: [processApi.env.PATH, `${home}/.local/bin`, `${home}/.grok/bin`, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(Platform.isWin ? ';' : ':') };
  return { childProcess, home, processApi, env, fs, os };
}

async function* cliEventLines(stdout: import('node:stream').Readable): AsyncGenerator<string> {
  let buffer = '';
  for await (const chunk of stdout.iterator({ destroyOnReturn: false })) {
    buffer += String(chunk);
    if (buffer.length > 8_000_000) throw new Error('CLI event exceeded the output limit.');
    let end: number;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.trim();
}

type CliProbe = { status: 'found'; binary: string } | { status: 'missing' | 'unavailable' };

export async function probeLocalCli(kind: Endpoint['kind'], binaryPath?: string, signal?: AbortSignal): Promise<CliProbe> {
  const { childProcess, home, env, processApi } = await desktopRuntime();
  const candidates = localCliCandidates(kind, home, processApi.platform, binaryPath);
  let unavailable = false;
  for (const candidate of candidates) {
    if (signal?.aborted) throw new Error('CLI discovery cancelled.');
    if (/\0|\r|\n/.test(candidate)) continue;
    const status = await new Promise<CliProbe['status']>(resolve => {
      const child = childProcess.spawn(candidate, kind === 'grok-cli' ? ['--no-auto-update', '--version'] : ['--version'], { shell: false, cwd: home, env, detached: !Platform.isWin, windowsHide: true, stdio: 'ignore' });
      let settled = false;
      const finish = (result: CliProbe['status'], terminate = false) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        if (terminate) {
          // Metadata probes have no user work to flush. Kill the owned group so
          // a stuck wrapper cannot leave a subprocess behind after timeout.
          try {
            if (!Platform.isWin && child.pid) processApi.kill(-child.pid, 'SIGKILL');
            else child.kill('SIGKILL');
          } catch { /* Probe may already have exited. */ }
        }
        resolve(result);
      };
      const timer = window.setTimeout(() => finish('unavailable', true), 4000);
      const abort = () => finish('unavailable', true);
      signal?.addEventListener('abort', abort, { once: true });
      child.once('error', (error: NodeJS.ErrnoException) => finish(error.code === 'ENOENT' ? 'missing' : 'unavailable', true));
      child.once('close', code => finish(code === 0 ? 'found' : 'unavailable'));
      if (signal?.aborted) abort();
    });
    if (signal?.aborted) throw new Error('CLI discovery cancelled.');
    if (status === 'found') return { status, binary: candidate };
    if (status === 'unavailable') unavailable = true;
  }
  return { status: unavailable ? 'unavailable' : 'missing' };
}

export async function findLocalCli(kind: Endpoint['kind'], binaryPath?: string, signal?: AbortSignal): Promise<string | null> {
  const result = await probeLocalCli(kind, binaryPath, signal);
  return result.status === 'found' ? result.binary : null;
}

function applyProxy(env: Record<string, string | undefined>, proxy?: string) {
  if (!proxy) return;
  if (!['http:', 'https:', 'socks5:', 'socks5h:'].includes(new URL(proxy).protocol)) throw new Error('Unsupported CLI proxy protocol.');
  Object.assign(env, { HTTP_PROXY: proxy, HTTPS_PROXY: proxy, ALL_PROXY: proxy });
}

/** Read only CLI capability metadata. No user messages, threads or model turns. */
export async function discoverLocalCliModels(ep: Endpoint, cwd: string, proxy?: string, signal?: AbortSignal, detectedBinary?: string): Promise<CliModelInfo[]> {
  if (ep.kind === 'custom-api') throw new Error('Expected a local CLI endpoint.');
  const binary = detectedBinary ?? await findLocalCli(ep.kind, ep.binaryPath, signal);
  if (!binary) throw new Error('CLI not found. Install and sign in, or configure its executable path.');
  if (signal?.aborted) throw new Error('CLI discovery cancelled.');
  const { childProcess, env, processApi, os } = await desktopRuntime();
  applyProxy(env, proxy);
  const textKind = ep.kind === 'opencode-cli' || ep.kind === 'pi-cli' ? ep.kind : null;
  const codex = ep.kind === 'codex-cli';
  const grok = ep.kind === 'grok-cli';
  const args = grok ? ['--no-auto-update', 'agent', 'stdio'] : codex ? ['-c', 'mcp_servers={}', 'app-server'] : ['--print', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}', '--permission-prompts', 'none', '--tools', ''];
  const catalogArgs = textKind === 'pi-cli' ? [...PI_CONTEXT_FLAGS, '--offline', '--list-models']
    : textKind === 'opencode-cli' ? ['models', '--standalone'] : args;
  const child = childProcess.spawn(binary, catalogArgs, { cwd: textKind ? os.tmpdir() : cwd, env: { ...env, NO_COLOR: '1' }, shell: false,
    detached: !Platform.isWin, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  return new Promise<CliModelInfo[]>((resolve, reject) => {
    let settled = false, buffer = '', size = 0, requestId = 1, pages = 0;
    const models = new Map<string, CliModelInfo>();
    const cursors = new Set<string>();
    let killTimer: number | undefined;
    const kill = (hard = false) => {
      try {
        if (!Platform.isWin && child.pid) processApi.kill(-child.pid, hard ? 'SIGKILL' : 'SIGTERM');
        else child.kill(hard ? 'SIGKILL' : 'SIGTERM');
      } catch { /* Only this metadata process is owned by the request. */ }
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      child.stdin.end();
      if (child.exitCode === null && child.signalCode === null) kill();
      if (child.exitCode === null && child.signalCode === null) killTimer = window.setTimeout(() => kill(true), 1000);
      if (error) reject(error);
      else if (!models.size) reject(new Error('CLI returned no model capabilities. Update the CLI or check its login.'));
      else resolve([...models.values()]);
    };
    const abort = () => finish(new Error('CLI discovery cancelled.'));
    const timer = window.setTimeout(() => finish(new Error('CLI model discovery timed out. Check the CLI login and proxy, then retry.')), 15_000);
    signal?.addEventListener('abort', abort, { once: true });
    const send = (message: unknown) => { if (!settled) child.stdin.write(JSON.stringify(message) + '\n'); };
    const list = (cursor?: string) => { requestId++; send({ id: requestId, method: 'model/list', params: { limit: 100, includeHidden: false, ...(cursor ? { cursor } : {}) } }); };
    child.once('error', error => finish(error));
    child.once('close', code => {
      if (killTimer) window.clearTimeout(killTimer);
      if (textKind && code === 0 && !settled) {
        for (const model of textCliModels(textKind, buffer)) models.set(model.id, model);
        if (textKind === 'pi-cli' && !models.size) finish(new Error('Pi reported no models. Configure a provider using /login in Pi or its API key.'));
        else finish();
      } else finish(new Error('CLI closed before returning model capabilities.'));
    });
    child.stdin.on('error', error => finish(error));
    child.stderr.resume(); // Login diagnostics may contain local details; never persist them.
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (settled) return;
      size += chunk.length; buffer += chunk;
      if (size > 2_000_000) { finish(new Error('CLI model metadata exceeded the size limit.')); return; }
      if (textKind) return;
      let newline: number;
      while (!settled && (newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let row: Record<string, unknown>;
        try { row = cliRecord(JSON.parse(line) as unknown); } catch { finish(new Error('CLI returned invalid model metadata.')); return; }
        if (grok) {
          if (row.method && row.id !== undefined) {
            send({ jsonrpc: '2.0', id: row.id, error: { code: -32601, message: 'Metadata discovery does not permit client actions.' } });
            continue;
          }
          if (row.id !== requestId) continue;
          if (row.error) { finish(new Error('Grok rejected model discovery. Update Grok and retry.')); return; }
          if (requestId === 1) { requestId++; send({ jsonrpc: '2.0', id: requestId, method: '_x.ai/models/list', params: {} }); continue; }
          const envelope = cliRecord(row.result);
          if (envelope.error) { finish(new Error('Grok could not read its model catalog. Check Grok login.')); return; }
          const result = cliRecord(envelope.result);
          for (const model of parseCliModels(ep.kind, result.availableModels)) models.set(model.id, { ...model, isDefault: model.id === result.currentModelId });
          finish();
        } else if (codex) {
          if (row.id !== requestId) continue;
          if (row.error) { finish(new Error('Codex rejected model discovery. Update the CLI and retry.')); return; }
          if (requestId === 1) { send({ method: 'initialized' }); list(); continue; }
          const result = cliRecord(row.result);
          for (const model of parseCliModels(ep.kind, result.data)) models.set(model.id, model);
          const cursor = result.nextCursor;
          if (typeof cursor === 'string' && cursor && ++pages < 10 && !cursors.has(cursor)) { cursors.add(cursor); list(cursor); }
          else finish();
        } else if (row.type === 'control_response') {
          const response = cliRecord(row.response);
          if (response.request_id !== 'glossa-models') continue;
          if (response.subtype !== 'success') { finish(new Error('Claude Code rejected model discovery. Update the CLI and retry.')); return; }
          for (const model of parseCliModels(ep.kind, cliRecord(response.response).models)) models.set(model.id, model);
          finish();
        } else if (row.type === 'control_request') {
          send({ type: 'control_response', response: { subtype: 'error', request_id: row.request_id, error: 'Model discovery does not permit tool execution.' } });
        }
      }
    });
    if (textKind) child.stdin.end();
    else send(grok ? { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } } } : codex ? { id: 1, method: 'initialize', params: { clientInfo: { name: 'glossa', version: '1.2.0' }, capabilities: {} } } : { type: 'control_request', request_id: 'glossa-models', request: { subtype: 'initialize' } });
    if (signal?.aborted) abort();
  });
}

export class LocalCliProvider implements LLMProvider {
  id: string;
  displayName: string;
  constructor(private ep: Endpoint, private vaultRoot?: string, private proxy?: string) { this.id = ep.id; this.displayName = ep.label; }
  defaultModel() { return this.ep.model ?? ''; }
  async isAvailable() { return !!(await findLocalCli(this.ep.kind, this.ep.binaryPath)); }
  async testConnect() { const ok = await this.isAvailable(); return { ok, message: ok ? 'CLI found. Uses its existing local login.' : 'CLI not found. Install and sign in in your terminal, or set the executable path.' }; }

  async *stream(request: ChatRequest): AsyncGenerator<ChatChunk> {
    if (request.signal?.aborted) return;
    if (request.attachedImages?.length) throw new Error('Local CLI chat currently accepts text and vault file references. Use an API endpoint for image attachments.');
    const cwd = this.vaultRoot;
    if (!cwd) throw new Error('Local CLI requires a filesystem vault.');
    const binary = await findLocalCli(this.ep.kind, this.ep.binaryPath, request.signal);
    if (!binary) throw new Error('Local CLI not found. Set its executable path in Glossa settings after installing and signing in.');
    if (request.signal?.aborted) return;
    if (this.ep.kind === 'codex-cli' && this.ep.codexNativeSession && request.nativeSession) {
      yield* this.nativeStream(binary, cwd, request);
      return;
    }
    const { childProcess, processApi, env, fs, os } = await desktopRuntime();
    applyProxy(env, this.proxy);
    const args = cliArguments(this.ep, request, cwd);
    // Grok accepts a prompt file, not stdin. Keep conversation text out of argv;
    // only this process's private temporary directory is written and removed.
    let promptDir: string | undefined;
    let child: ReturnType<typeof childProcess.spawn>;
    try {
      if (this.ep.kind === 'grok-cli') {
        promptDir = fs.mkdtempSync(`${os.tmpdir()}/glossa-grok-`);
        const promptPath = `${promptDir}/prompt.txt`;
        fs.writeFileSync(promptPath, cliPrompt(request), { mode: 0o600 });
        args.push('--prompt-file', promptPath);
      }
      if (this.ep.kind === 'opencode-cli') {
        promptDir = fs.mkdtempSync(`${os.tmpdir()}/glossa-opencode-`);
        fs.writeFileSync(`${promptDir}/opencode.json`, JSON.stringify(OPENCODE_CHAT_CONFIG), { mode: 0o600 });
      }
      const runDirectory = this.ep.kind === 'opencode-cli' ? promptDir : cwd;
      child = childProcess.spawn(binary, args, { cwd: runDirectory, env, shell: false, detached: !Platform.isWin, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (error: unknown) {
      if (promptDir) fs.rmSync(promptDir, { recursive: true, force: true });
      throw error;
    }
    // Every launch above explicitly uses pipes.
    const stdin = child.stdin, stdout = child.stdout, stderrStream = child.stderr;
    const decoder = this.ep.kind === 'pi-cli' || this.ep.kind === 'opencode-cli'
      ? new TextCliDecoder(this.ep.kind) : new CliDecoder(this.ep.kind);
    let stderr = '', failure: Error | undefined;
    let codexTurnFinished = false;
    const finished = new Promise<number | null>(resolve => {
      child.once('error', error => { failure = error; resolve(null); });
      child.once('close', code => resolve(code));
    });
    // Stop only this owned process. SIGKILL is a bounded fallback for unresponsive CLIs.
    let killTimer: number | undefined;
    const kill = (signal: 'SIGTERM' | 'SIGKILL') => {
      if (!child.pid) return;
      try {
        if (!Platform.isWin) processApi.kill(-child.pid, signal);
        else childProcess.spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill(signal));
      } catch { /* The owned process group already exited. */ }
    };
    const stop = () => { kill('SIGTERM'); killTimer ??= window.setTimeout(() => kill('SIGKILL'), 1500); };
    const timeout = window.setTimeout(() => { failure = new Error('Local CLI exceeded the 30-minute run limit.'); stop(); }, 30 * 60_000);
    request.signal?.addEventListener('abort', stop, { once: true });
    if (request.signal?.aborted) stop();
    stderrStream.setEncoding('utf8');
    stderrStream.on('data', (data: string) => { stderr = (stderr + data).slice(-8000); });
    stdin.on('error', error => { if (!request.signal?.aborted) failure = error; });
    stdin.end(this.ep.kind === 'grok-cli' ? undefined : cliPrompt(request));
    stdout.setEncoding('utf8');
    try {
      for await (const line of cliEventLines(stdout)) {
        if (request.signal?.aborted) return;
        let event: unknown;
        try { event = JSON.parse(line) as unknown; } catch { throw new Error('CLI returned invalid JSON. Update the CLI or verify its executable path.'); }
        for (const value of decoder.decode(event)) {
          if (this.ep.kind === 'codex-cli' && value.type === 'final') {
            if (failure) throw failure;
            if (child.exitCode !== null && child.exitCode !== 0) throw new Error(`CLI exited ${child.exitCode}. ${stderr.slice(-1500)}`);
            codexTurnFinished = true;
          }
          yield value;
          if (codexTurnFinished) return;
        }
      }
      const code = await finished;
      if (request.signal?.aborted) return;
      if (failure) throw failure;
      if (code !== 0 || !decoder.completed) throw new Error(`CLI exited ${code ?? 'unexpectedly'}. ${stderr.slice(-1500) || 'No final response received; check the CLI login in your terminal.'}`);
    } finally {
      window.clearTimeout(timeout);
      request.signal?.removeEventListener('abort', stop);
      let exitGrace: number | undefined;
      if (child.exitCode === null && child.signalCode === null) {
        stdout.resume();
        // turn.completed ends the reply. Let Codex flush and exit independently.
        if (codexTurnFinished && !request.signal?.aborted) exitGrace = window.setTimeout(stop, 1500);
        else stop();
      }
      void finished.finally(() => {
        window.clearTimeout(exitGrace);
        window.clearTimeout(killTimer);
      });
      if (promptDir) {
        await finished;
        fs.rmSync(promptDir, { recursive: true, force: true });
      }
    }
  }

  private async *nativeStream(binary: string, cwd: string, request: ChatRequest): AsyncGenerator<ChatChunk> {
    const { childProcess, processApi, env } = await desktopRuntime();
    applyProxy(env, this.proxy);
    const policyKey = await codexPolicyKey(this.ep, request, cwd);
    const child = childProcess.spawn(binary, ['-c', 'mcp_servers={}', 'app-server'], {
      cwd, env, shell: false, detached: !Platform.isWin, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let failure: Error | undefined, buffer = '', stderr = '', killTimer: number | undefined;
    // An old Codex without app-server explains itself only on stderr.
    const stderrTail = () => stderr.trim() ? `\n${stderr.trim().slice(-1500)}` : '';
    const exited = new Promise<void>(resolve => { child.once('close', () => resolve()); child.once('error', () => resolve()); });
    const kill = (hard = false) => {
      try {
        if (!Platform.isWin && child.pid) processApi.kill(-child.pid, hard ? 'SIGKILL' : 'SIGTERM');
        else if (child.pid) childProcess.spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
      } catch { /* This request only owns this child process group. */ }
    };
    const protocol = new CodexSessionProtocol(this.ep, request, cwd, policyKey, value => {
      if (!child.stdin.destroyed) child.stdin.write(JSON.stringify(value) + '\n');
    });
    const stop = () => {
      protocol.interrupt();
      child.stdin.end();
      kill();
      killTimer ??= window.setTimeout(() => kill(true), 1500);
    };
    const startup = window.setTimeout(() => { failure = new Error(`Codex app-server setup timed out. Check its version and login.${stderrTail()}`); stop(); }, 30_000);
    const deadline = window.setTimeout(() => { failure = new Error('Codex exceeded the 30-minute run limit.'); stop(); }, 30 * 60_000);
    child.on('error', error => { failure = error; });
    child.stdin.on('error', error => { if (!request.signal?.aborted) { failure = error; kill(); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (data: string) => { stderr = (stderr + data).slice(-8000); });
    child.stdout.setEncoding('utf8');
    request.signal?.addEventListener('abort', stop, { once: true });
    try {
      if (request.signal?.aborted) { stop(); return; }
      protocol.start();
      for await (const part of child.stdout) {
        if (request.signal?.aborted) return;
        buffer += String(part);
        if (buffer.length > 8_000_000) throw new Error('Codex event exceeded the output limit.');
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim(); buffer = buffer.slice(newline + 1);
          if (!line) continue;
          let event: unknown;
          try { event = JSON.parse(line) as unknown; } catch { throw new Error('Codex returned invalid app-server JSON.'); }
          const row = cliRecord(event);
          if (row.id === 3 && !row.error) window.clearTimeout(startup);
          for (const chunk of await protocol.receive(event)) yield chunk;
          if (protocol.completed) return;
        }
      }
      if (request.signal?.aborted) return;
      throw failure ?? new Error(`Codex disconnected before completing this turn. Partial results were kept; no task was replayed.${stderrTail()}`);
    } finally {
      window.clearTimeout(startup); window.clearTimeout(deadline);
      request.signal?.removeEventListener('abort', stop);
      if (child.exitCode === null && child.signalCode === null) stop();
      void exited.finally(() => { if (killTimer) window.clearTimeout(killTimer); });
    }
  }
}
