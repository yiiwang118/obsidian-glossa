import { App, Modal, Notice } from 'obsidian';
import type { Endpoint } from '../types';
import { el, setTrustedSvg } from '../utils/dom';
import { bi } from '../utils/i18n';
import { brandLabels, paintProviderIcon, providerIcon, providerMarks, type ProviderAppearance, type ProviderMark, type IconStyle } from './provider_icon';

export function editProviderIcon(app: App, ep: Endpoint, save: (value: ProviderAppearance) => Promise<void>) {
  class IconModal extends Modal {
    onOpen() {
      const draft: ProviderAppearance = { ...ep.iconAppearance };
      this.setTitle(bi('Provider icon', '模型商图标'));
      const header = el('div', { parent: this.contentEl, className: 'nc-icon-preview' });
      const preview = el('span', { parent: header });
      el('strong', { parent: header, text: ep.label });
      const grid = el('div', { parent: this.contentEl, className: 'nc-icon-grid' });
      const buttons = new Map<ProviderMark, HTMLButtonElement>();
      const colorLabel = el('label', { parent: this.contentEl, className: 'nc-icon-field', text: bi('Color', '颜色') });
      const color = el('input', { parent: colorLabel, type: 'color' });
      const styleLabel = el('label', { parent: this.contentEl, className: 'nc-icon-field', text: bi('Style', '样式') });
      const style = el('select', { parent: styleLabel });
      for (const [value, label] of [['plain', bi('Plain', '简洁')], ['tint', bi('Tinted', '浅色底')], ['outline', bi('Outline', '描边')]]) {
        el('option', { parent: style, text: label, attrs: { value } });
      }
      const update = () => {
        const icon = providerIcon(ep, draft);
        paintProviderIcon(preview, icon);
        for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(icon.mark === key));
        color.value = icon.color ?? '#808080';
        style.value = draft.style ?? 'plain';
      };
      for (const key of Object.keys(providerMarks) as ProviderMark[]) {
        const label = brandLabels[key] ?? key;
        const button = el('button', { parent: grid, type: 'button', title: label, attrs: { 'aria-label': label } });
        setTrustedSvg(button, providerMarks[key]);
        buttons.set(key, button);
        button.onclick = () => { draft.mark = key; update(); };
      }
      color.oninput = () => { draft.color = color.value; update(); };
      style.onchange = () => { draft.style = style.value as IconStyle; update(); };
      const actions = el('div', { parent: this.contentEl, className: 'nc-effort-actions' });
      el('button', { parent: actions, type: 'button', text: bi('Reset to automatic', '恢复自动'), onClick: () => {
        delete draft.mark; delete draft.color; delete draft.style; update();
      } });
      const apply = el('button', { parent: actions, type: 'button', className: 'mod-cta', text: bi('Save', '保存') });
      apply.onclick = async () => {
        apply.disabled = true;
        try { await save(draft); this.close(); }
        catch { new Notice(bi('Could not save the icon.', '图标保存失败。')); apply.disabled = false; }
      };
      update();
    }
    onClose() { this.contentEl.empty(); }
  }
  new IconModal(app).open();
}
