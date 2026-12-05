import { setVars } from '../utils/dom';
import { bi } from '../utils/i18n';

/** The single Font size setting scales every Glossa chat surface: prose,
 *  reasoning and captions follow one slider rather than separate knobs. */
export function applyChatFontVars(root: HTMLElement, fontSize: number | undefined) {
  const size = Math.max(11, Math.min(18, fontSize ?? 13));
  setVars(root, {
    ['--nc-base-font']: `${size}px`,
    ['--nc-reasoning-font']: `${size}px`,
    // Explicit px feeders for spots that need integer rounding for crispness.
    ['--nc-font-sm']: `${Math.max(10, size - 2)}px`,
    ['--nc-font-xs']: `${Math.max(9, size - 3)}px`,
  });
}

/** Activity shown while the model works before anything arrives. */
export function thinkingLabel(): string {
  return bi('Thinking...', '思考中…');
}

/** Title of a reasoning card; `null` while nothing has arrived yet. */
export function reasoningLabel(chars: number | null, streaming = false): string {
  if (chars === null) return bi('🧠 Reasoning (streaming…)', '🧠 推理（生成中…）');
  const n = chars.toLocaleString();
  return streaming
    ? bi(`🧠 Reasoning (${n} chars · streaming)`, `🧠 推理（${n} 字符 · 生成中）`)
    : bi(`🧠 Reasoning (${n} chars)`, `🧠 推理（${n} 字符）`);
}

export function formatElapsed(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000); const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m${s}s`;
}
