import type { Endpoint, PermissionLevel } from '../types';
import { clear, el, setTrustedSvg } from '../utils/dom';
import { bi } from '../utils/i18n';
import { ICON } from './icons';
import type { Popup } from './popup';

function permissionChoices(cli: boolean) {
  return [
    { value: 'read-only', label: bi('Read only', '只读'), icon: ICON.eye,
      hint: bi('Read and search notes.', '读取和搜索笔记。') },
    { value: 'workspace-write', label: bi('Vault write', '库内写入'), icon: ICON.lock,
      hint: cli ? bi('Allow supported CLI edits in Act mode.', 'Act 模式下可使用 CLI 支持的编辑工具。')
        : bi('Edit notes in Act mode under your approval rules.', 'Act 模式下按审批规则修改笔记。') },
    { value: 'full', label: bi('Full access', '完整权限'), icon: ICON.shieldAlert,
      hint: cli ? bi('Use the same native CLI write scope.', '沿用该 CLI 的原生写入范围。')
        : bi('Use enabled tools in Act mode under your approval rules.', 'Act 模式下按审批规则调用已启用的工具。') },
  ] as const;
}

export function paintPermissionTrigger(button: HTMLElement, level: PermissionLevel) {
  const choices = permissionChoices(false);
  const choice = choices.find(option => option.value === level) ?? choices[0];
  clear(button);
  const icon = el('span', { className: 'nc-pill-glyph', parent: button, attrs: { 'aria-hidden': 'true' } });
  setTrustedSvg(icon, choice.icon);
  el('span', { className: 'nc-pill-text', parent: button, text: choice.label });
  const caret = el('span', { className: 'nc-permission-caret', parent: button, attrs: { 'aria-hidden': 'true' } });
  setTrustedSvg(caret, ICON.chevronDown);
  button.title = bi(`Agent permissions · ${choice.label}`, `Agent 权限 · ${choice.label}`);
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'menu');
  if (!button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', 'false');
}

export function showPermissionMenu(popup: Popup, trigger: HTMLElement, current: PermissionLevel,
  onChange: (value: PermissionLevel) => Promise<void>, endpoint?: Endpoint, plan = false) {
  if (popup.currentAnchor() === trigger) { popup.hide(); return; }
  const cli = !!endpoint && endpoint.kind !== 'custom-api';
  const title = cli ? bi('Local CLI permissions', '本地 CLI 权限') : bi('Agent permissions', 'Agent 权限');
  const textOnly = endpoint?.kind === 'pi-cli' || endpoint?.kind === 'opencode-cli' || (endpoint?.kind === 'custom-api' && endpoint.useObsidianFetch);
  const close = () => { popup.hide(); trigger.focus(); };
  popup.show(trigger, [], { panel: { label: title, render: parent => {
    parent.classList.add('nc-permission-menu');
    parent.setAttribute('role', 'menu');
    el('div', { parent, className: 'nc-permission-heading', text: title, attrs: { 'aria-hidden': 'true' } });
    const rows = permissionChoices(cli).map(choice => {
      const checked = choice.value === current;
      const row = el('button', { parent, type: 'button', className: 'nc-permission-row',
        attrs: { role: 'menuitemradio', 'aria-checked': String(checked), 'aria-label': choice.label, 'aria-description': choice.hint },
        onClick: () => { close(); if (!checked) void onChange(choice.value); },
      });
      row.tabIndex = -1;
      const icon = el('span', { parent: row, className: 'nc-permission-icon', attrs: { 'aria-hidden': 'true' } });
      setTrustedSvg(icon, choice.icon);
      const copy = el('span', { parent: row, className: 'nc-permission-copy' });
      const heading = el('span', { parent: copy, className: 'nc-permission-name' });
      el('span', { parent: heading, text: choice.label });
      if (checked) el('span', { parent: heading, className: 'nc-permission-badge', text: bi('Global setting', '全局设置'),
        title: bi('Also selected in Agent settings.', '与 Agent 设置中的权限档位同步。') });
      el('span', { parent: copy, className: 'nc-permission-hint', text: choice.hint });
      if (checked) {
        const check = el('span', { parent: row, className: 'nc-permission-check', attrs: { 'aria-hidden': 'true' } });
        setTrustedSvg(check, ICON.checkThick);
      }
      return row;
    });
    const note = textOnly ? bi('This connection uses text only.', '当前接入仅处理文本。')
      : plan ? bi('Plan mode uses read-only tools.', '当前为 Plan 模式，仅可使用只读工具。') : '';
    if (note) {
      parent.setAttribute('aria-description', note);
      el('div', { parent, className: 'nc-permission-note', text: note });
    }
    parent.addEventListener('keydown', event => {
      if (event.key === 'Tab') { close(); return; }
      const i = rows.indexOf(parent.ownerDocument.activeElement as HTMLButtonElement);
      let next: number;
      switch (event.key) {
        case 'ArrowDown': next = (i + 1) % rows.length; break;
        case 'ArrowUp': next = (i - 1 + rows.length) % rows.length; break;
        case 'Home': next = 0; break;
        case 'End': next = rows.length - 1; break;
        default: return;
      }
      event.preventDefault();
      rows[next].focus();
    });
    return rows.find(row => row.getAttribute('aria-checked') === 'true') ?? rows[0];
  } } });
}
