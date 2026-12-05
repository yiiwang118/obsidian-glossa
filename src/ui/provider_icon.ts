import type { Endpoint } from '../types';
import { officialProvider } from '../providers/reasoning_catalog';
import { setStyle, setTrustedSvg } from '../utils/dom';
import { API_BRAND_MARKS } from './api_brand_marks';
import { ICON } from './icons';

const symbols = {
  orbit: ICON.globe, spark: ICON.sparkles, bolt: ICON.zap, branch: ICON.branch,
  link: ICON.link, brain: ICON.brain, database: ICON.database, layers: ICON.copy,
};
export const providerMarks = { ...API_BRAND_MARKS, ...symbols };
export type ProviderMark = keyof typeof providerMarks;
export type IconStyle = NonNullable<ProviderAppearance['style']>;
export type ProviderAppearance = NonNullable<Endpoint['iconAppearance']>;
export const brandLabels: Partial<Record<ProviderMark, string>> = {
  openai: 'OpenAI', anthropic: 'Anthropic', deepseek: 'DeepSeek', qwen: 'Qwen', zhipu: 'GLM',
  zai: 'Z.ai', kimi: 'Kimi', minimax: 'MiniMax', doubao: 'Doubao', xiaomimimo: 'MiMo',
  gemini: 'Gemini', xai: 'xAI', openrouter: 'OpenRouter', groq: 'Groq', together: 'Together',
  ollama: 'Ollama', lmstudio: 'LM Studio', deepinfra: 'DeepInfra', siliconcloud: 'SiliconFlow', yi: 'Yi',
};
const extraHosts: Record<string, ProviderMark> = {
  'api.z.ai': 'zai', 'api.lingyiwanwu.com': 'yi', 'openrouter.ai': 'openrouter',
  'api.together.xyz': 'together', 'api.together.ai': 'together', 'api.groq.com': 'groq',
  'api.deepinfra.com': 'deepinfra', 'api.siliconflow.cn': 'siliconcloud', 'api.siliconflow.com': 'siliconcloud',
};

function detectMark(ep: Endpoint): ProviderMark | undefined {
  let url: URL;
  try { url = new URL(ep.baseUrl ?? ''); } catch { return; }
  if (!['http:', 'https:'].includes(url.protocol)) return;
  const host = url.hostname;
  if (Object.prototype.hasOwnProperty.call(extraHosts, host)) return extraHosts[host];
  if (['localhost', '127.0.0.1', '[::1]'].includes(host)) {
    if (url.port === '11434') return 'ollama';
    if (url.port === '1234') return 'lmstudio';
  }
  const provider = officialProvider({ kind: ep.kind, baseUrl: ep.baseUrl,
    apiStyle: host === 'api.anthropic.com' ? 'anthropic' : 'openai' });
  if (provider === 'glm') return 'zhipu';
  if (provider === 'mimo') return 'xiaomimimo';
  return provider ?? undefined;
}

const colors = ['#5672b4', '#9871bc', '#428574', '#b76677', '#a57445', '#568695'];
export function providerIcon(ep: Endpoint, appearance = ep.iconAppearance ?? {}) {
  // Endpoint IDs are random on creation. Reusing the ID keeps older endpoints
  // and new custom gateways visually stable without a settings migration.
  let hash = 0;
  for (const character of ep.id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  const autoMark = detectMark(ep);
  const generic = Object.keys(symbols) as (keyof typeof symbols)[];
  const mark = appearance.mark && Object.prototype.hasOwnProperty.call(providerMarks, appearance.mark)
    ? appearance.mark as ProviderMark : autoMark ?? generic[hash % generic.length];
  const color = /^#[\da-f]{6}$/i.test(appearance.color ?? '') ? appearance.color
    : autoMark ? undefined : colors[Math.floor(hash / generic.length) % colors.length];
  const style = appearance.style === 'tint' || appearance.style === 'outline' ? appearance.style : 'plain';
  return { mark, svg: providerMarks[mark], color, className: 'nc-api-mark nc-api-mark-' + style };
}

export function paintProviderIcon(el: HTMLElement, icon: ReturnType<typeof providerIcon>) {
  el.className = icon.className;
  setStyle(el, { color: icon.color ?? '' });
  setTrustedSvg(el, icon.svg);
}
