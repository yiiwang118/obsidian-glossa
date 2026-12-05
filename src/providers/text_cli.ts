import type { CliModelInfo } from '../types';
import type { ChatChunk } from './types';

export const PI_CONTEXT_FLAGS = ['--no-tools', '--no-extensions', '--no-mcp', '--no-skills', '--no-context-files', '--no-approve', '--no-prompt-templates', '--no-session'];
const deny = { action: '*', resource: '*', effect: 'deny' };
export const OPENCODE_CHAT_CONFIG = {
  agents: { glossa: { description: 'Glossa text chat', mode: 'primary', permissions: [deny] } },
  policies: ['tool.use', 'plugin.use', 'mcp.use', 'skill.use'].map(action => ({ action, resource: '*', effect: 'deny' })),
};

export function textCliModels(kind: 'pi-cli' | 'opencode-cli', output: string): CliModelInfo[] {
  const ids = new Set<string>();
  for (const line of output.split(/\r?\n/)) {
    let id = line.trim();
    if (kind === 'pi-cli') {
      const match = /^(\S+)\s+(\S+)\s+\S+\s+\S+\s+(yes|no)\s+(yes|no)$/i.exec(id);
      if (!match) continue;
      id = match[1] + '/' + match[2];
    }
    if (/^[a-zA-Z0-9][\w.-]*\/[\w.\-/:#@+]+$/u.test(id) && id.length <= 256) ids.add(id);
  }
  return Array.from(ids, id => ({ id, label: id, efforts: [] }));
}

type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === 'object' ? value as Row : {};
const str = (value: unknown) => typeof value === 'string' ? value : '';

export class TextCliDecoder {
  completed = false;
  private text = '';
  private piMessage: Row = {};
  constructor(private kind: 'pi-cli' | 'opencode-cli') {}

  decode(raw: unknown): ChatChunk[] {
    const event = row(raw);
    if (this.kind === 'pi-cli') {
      if (event.type === 'message_end' && row(event.message).role === 'assistant') this.piMessage = row(event.message);
      if (event.type !== 'agent_end' || event.willRetry || this.completed) return [];
      this.completed = true;
      const message = this.piMessage;
      if (message.stopReason === 'error' || message.stopReason === 'aborted') {
        return [{ type: 'error', error: str(message.errorMessage) || 'Pi stopped before completing the response.' }];
      }
      const blocks = Array.isArray(message.content) ? message.content.map(row) : [];
      const text = blocks.filter(b => b.type === 'text').map(b => str(b.text)).join('');
      if (!text) return [{ type: 'error', error: 'Pi returned no assistant text.' }];
      return [{ type: 'text', text }, { type: 'final', text }];
    }
    if (event.type === 'error') {
      this.completed = true;
      return [{ type: 'error', error: str(row(event.error).message) || 'OpenCode run failed.' }];
    }
    const part = row(event.part);
    if (event.type === 'reasoning') return [{ type: 'reasoning', text: str(part.text) }];
    if (event.type === 'text') {
      const text = str(part.text);
      this.text += text;
      return [{ type: 'text', text }];
    }
    if (event.type === 'step_finish' && part.reason !== 'tool-calls') {
      this.completed = true;
      return [{ type: 'final', text: this.text }];
    }
    return [];
  }
}
