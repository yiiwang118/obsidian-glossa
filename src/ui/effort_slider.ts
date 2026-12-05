import type { ReasoningEntry, ReasoningProfile } from '../providers/reasoning_catalog';
import { REASONING_EFFORT_OPTIONS } from '../types';
import { el, setVars } from '../utils/dom';
import { bi } from '../utils/i18n';

export function renderEffortSlider(parent: HTMLElement, profile: ReasoningProfile,
  current: ReasoningEntry | null, custom: string | undefined,
  select: (entry: ReasoningEntry) => void, customize: () => void, chooseModel: () => void) {
  const title = el('div', { parent, className: 'nc-effort-heading', text: bi('Reasoning effort', '推理强度') });
  const value = el('strong', { parent: title, text: custom ?? current?.label ?? '—' });
  const levels = profile.entries.filter(entry => entry.kind !== 'omit')
    .sort((a, b) => REASONING_EFFORT_OPTIONS.indexOf(a.value) - REASONING_EFFORT_OPTIONS.indexOf(b.value));
  const automatic = profile.entries.find(entry => entry.kind === 'omit');
  let slider: HTMLInputElement | undefined;
  const choices = new Map<ReasoningEntry, HTMLButtonElement>();
  const choose = (entry: ReasoningEntry) => {
    current = entry;
    custom = undefined;
    value.textContent = entry.label;
    slider?.classList.toggle('is-automatic', entry.kind === 'omit');
    for (const [option, button] of choices) button.setAttribute('aria-pressed', String(option === entry));
    select(entry);
  };
  if (levels.length > 1) {
    const labels = el('div', { parent, className: 'nc-effort-scale' });
    el('span', { parent: labels, text: bi('Faster', '更快') });
    el('span', { parent: labels, text: bi('More reasoning', '更深入') });
    const range = el('input', { type: 'range', parent, className: 'nc-effort-range', attrs: {
      min: '0', max: String(levels.length - 1), step: '1', 'aria-label': bi('Reasoning effort', '推理强度'),
    } });
    const selected = !custom && current ? levels.indexOf(current) : -1;
    const index = selected >= 0 ? selected : Math.max(0, levels.findIndex(entry => entry.isDefault));
    slider = range;
    range.classList.toggle('is-automatic', selected < 0);
    range.value = String(index);
    const preview = () => {
      const entry = levels[Number(range.value)];
      range.setAttribute('aria-valuetext', entry.label);
      setVars(range, { '--nc-effort-fill': (Number(range.value) * 100 / (levels.length - 1)) + '%' });
      return entry;
    };
    preview();
    range.oninput = () => { value.textContent = preview().label; };
    const commit = () => {
      const entry = preview();
      if (entry !== current || custom) choose(entry);
    };
    range.onchange = commit;
    // Selecting the thumb's existing position also replaces Auto or a custom value.
    range.addEventListener('pointerup', commit);
    range.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); commit(); } });
  }
  const actions = el('div', { parent, className: 'nc-effort-options' });
  const addChoice = (entry: ReasoningEntry) => {
    const button = el('button', { type: 'button', parent: actions, text: entry.label, onClick: () => choose(entry) });
    button.setAttribute('aria-pressed', String(!custom && entry === current));
    choices.set(entry, button);
  };
  if (levels.length === 1) addChoice(levels[0]);
  if (automatic) addChoice(automatic);
  if (profile.needsModel) el('button', { type: 'button', parent: actions, text: bi('Choose model…', '选择模型…'), onClick: chooseModel });
  if (profile.allowCustom || custom) el('button', { type: 'button', parent: actions, text: bi('Custom…', '自定义…'), onClick: customize });
}
