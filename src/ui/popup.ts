import { legacyKeyCode } from '../utils/obsidian_host';
import { el, clear, setStyle, setTrustedSvg } from '../utils/dom';
import { bi } from '../utils/i18n';

export interface PopupItem {
  /** Stable identity for searchable choices whose catalog may refresh while open. */
  key?: string;
  label: string;
  hint?: string;
  /** Read a status while this menu is open. Closing it cancels the read. */
  showAfterDetection?: boolean;
  readHint?: (signal: AbortSignal) => Promise<string | null>;
  iconSvg?: string;
  iconClass?: string;
  iconColor?: string;
  section?: string;
  /** Show a small ✓ before the label — used by the composer pickers
   *  (model / permission / reasoning) to indicate the current value. */
  checked?: boolean;
  /** Preserve a provider's brand icon and show its selection mark at the end. */
  trailingCheck?: boolean;
  /** Paint the row in danger colour for destructive actions. */
  danger?: boolean;
  searchText?: string;
  /** Keep management actions available while filtering model choices. */
  alwaysVisible?: boolean;
  onSelect: () => void | Promise<void>;
}

export interface PopupOptions {
  /** Interactive controls receive their native keyboard events. */
  panel?: { label: string; render: (parent: HTMLElement) => HTMLElement | void };
  searchPlaceholder?: string;
  emptyText?: string;
}

export function filterPopupItems(items: PopupItem[], query: string): PopupItem[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (!words.length) return items;
  const matches = items.filter(item => !item.alwaysVisible && words.every(word =>
    [item.label, item.section, item.hint, item.searchText].filter(Boolean).join(' ').toLocaleLowerCase().includes(word)));
  return [...matches, ...items.filter(item => item.alwaysVisible)];
}

export class Popup {
  private static instances = new Set<Popup>();
  private el: HTMLElement | null = null;
  private ownerDocument: Document | null = null;
  private ownerWindow: Window | null = null;
  private hintController: AbortController | null = null;
  private positionFrame: number | null = null;
  private outsideTimer: number | null = null;
  private itemEls: HTMLElement[] = [];
  private selectedIdx = -1;
  private items: PopupItem[] = [];
  private allItems: PopupItem[] = [];
  private listEl: HTMLElement | null = null;
  private searchEl: HTMLInputElement | null = null;
  private options: PopupOptions = {};
  private static nextListId = 0;
  private outsideClickHandler: ((e: MouseEvent) => void) | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private anchor: HTMLElement | null = null;
  private open = false;

  constructor() {
    Popup.instances.add(this);
  }

  private createElement(ownerDocument: Document): void {
    this.el = el('div', { className: 'nc-popup', parent: ownerDocument.body });
    this.el.setAttribute('role', 'listbox');
    this.el.setAttribute('aria-label', bi('Glossa menu', 'Glossa 菜单'));
    setStyle(this.el, { display: 'none' });
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.el.addEventListener('mouseleave', () => this.selectRow(-1));
  }

  destroy() {
    this.hide();
    Popup.instances.delete(this);
  }

  show(anchor: HTMLElement, items: PopupItem[], options: PopupOptions = {}) {
    this.hide();
    const ownerDocument = anchor.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow) return;
    this.hidePeers(ownerDocument);
    if (this.el?.ownerDocument !== ownerDocument) {
      this.el?.remove();
      this.createElement(ownerDocument);
    }
    const popup = this.el;
    if (!popup) return;
    this.ownerDocument = ownerDocument;
    this.ownerWindow = ownerWindow;
    this.allItems = items.filter(item => !item.showAfterDetection);
    this.items = this.allItems;
    this.options = options;
    this.anchor = anchor;
    this.anchor.setAttribute('aria-expanded', 'true');
    this.selectedIdx = -1;
    if (options.searchPlaceholder) {
      popup.classList.add('nc-popup-searchable');
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-label', options.searchPlaceholder);
      const searchWrap = el('div', { className: 'nc-popup-search-wrap', parent: popup });
      this.searchEl = el('input', { className: 'nc-popup-search', type: 'search', parent: searchWrap });
      this.searchEl.placeholder = options.searchPlaceholder;
      this.searchEl.setAttribute('aria-label', options.searchPlaceholder);
      this.searchEl.setAttribute('role', 'combobox');
      this.searchEl.setAttribute('aria-expanded', 'true');
      this.searchEl.setAttribute('aria-autocomplete', 'list');
      this.listEl = el('div', { className: 'nc-popup-results', parent: popup, attrs: { role: 'listbox' } });
      this.listEl.id = `glossa-popup-list-${++Popup.nextListId}`;
      this.listEl.setAttribute('aria-label', options.searchPlaceholder);
      this.searchEl.setAttribute('aria-controls', this.listEl.id);
      this.selectedIdx = this.items.findIndex(item => item.checked);
      this.searchEl.addEventListener('input', () => {
        this.items = filterPopupItems(this.allItems, this.searchEl?.value ?? '');
        this.selectedIdx = this.items.findIndex(item => !item.alwaysVisible);
        this.render();
      });
    }
    let initialFocus: HTMLElement | void;
    if (options.panel) {
      popup.classList.add('nc-control-popover');
      popup.setAttribute('role', 'dialog');
      popup.setAttribute('aria-label', options.panel.label);
      initialFocus = options.panel.render(popup);
      popup.addEventListener('focusout', event => {
        if (event.relatedTarget && event.relatedTarget !== anchor && !popup.contains(event.relatedTarget as Node)) this.hide();
      });
    } else this.render();
    this.open = true;
    popup.classList.add('nc-popup-positioning');
    setStyle(popup, { display: this.searchEl ? 'flex' : 'block' });

    this.positionFrame = ownerWindow.requestAnimationFrame(() => {
      this.positionFrame = null;
      if (!this.open || this.anchor !== anchor) return;
      this.positionAtAnchor();
      popup.classList.remove('nc-popup-positioning');
      this.searchEl?.focus({ preventScroll: true });
      if (options.panel) (initialFocus || popup.querySelector<HTMLElement>('input:not(:disabled), button'))?.focus({ preventScroll: true });
      this.scrollSelectedIntoView();
    });
    this.installOutsideHandler();
    this.installKeyHandler();
    if (items.some(item => item.readHint)) {
      this.hintController = new AbortController();
      for (const item of items) {
        if (item.readHint) void this.refreshHint(item, items, this.hintController.signal);
      }
    }
  }

  private positionAtAnchor() {
    const popup = this.el, anchor = this.anchor, ownerWindow = this.ownerWindow;
    if (!popup || !anchor || !ownerWindow) return;
    const r = anchor.getBoundingClientRect();
    const rect = popup.getBoundingClientRect();
    const vw = ownerWindow.innerWidth, vh = ownerWindow.innerHeight;
    const popupH = rect.height;
    const popupW = Math.min(rect.width, 360);

    // Prefer ABOVE the anchor; fall back BELOW when there's no room.
    const spaceAbove = r.top;
    const spaceBelow = vh - r.bottom;
    let top: number;
    if (spaceAbove >= popupH + 8 || spaceAbove >= spaceBelow) {
      top = r.top - popupH - 6;
    } else {
      top = r.bottom + 6;
    }
    top = Math.max(6, Math.min(vh - popupH - 6, top));

    let left = r.left;
    left = Math.max(6, Math.min(vw - popupW - 6, left));

    setStyle(popup, { left: left + 'px' });
    setStyle(popup, { top: top  + 'px' });
  }

  private async refreshHint(item: PopupItem, order: PopupItem[], signal: AbortSignal) {
    let hint: string | null;
    try { hint = await item.readHint(signal); }
    catch { return; }
    if (signal.aborted || !this.el) return;
    const visible = hint !== null;
    const wasVisible = this.allItems.includes(item);
    if (visible === wasVisible && (item.hint ?? '') === (hint ?? '')) return;
    item.hint = hint ?? '';
    if (visible !== wasVisible) {
      const previousIndex = this.items.indexOf(item);
      const selected = this.items[this.selectedIdx];
      this.allItems = order.filter(candidate => candidate === item ? visible : this.allItems.includes(candidate));
      this.items = filterPopupItems(this.allItems, this.searchEl?.value ?? '');
      const nextSelection = selected === item ? Math.min(previousIndex, this.items.length - 1) : this.items.indexOf(selected);
      if (this.searchEl || order.some(candidate => candidate.section)) {
        this.selectedIdx = nextSelection;
        this.render();
      } else {
        if (visible) {
          const index = this.items.indexOf(item);
          const row = this.createRow(item, -1, this.el);
          const following = this.itemEls[index];
          if (following) this.el.insertBefore(row, following);
          this.itemEls.splice(index, 0, row);
        } else {
          this.itemEls.splice(previousIndex, 1)[0]?.remove();
        }
        // Existing rows keep their DOM identity and mouse/keyboard selection.
        if (selected === item) {
          this.selectedIdx = -1;
          this.selectRow(nextSelection);
        } else this.selectedIdx = nextSelection;
        this.updateEmptyState();
      }
      this.positionAtAnchor();
      return;
    }
    if (!visible) return;
    const row = this.itemEls[this.items.indexOf(item)];
    const label = row?.querySelector<HTMLElement>('.nc-popup-hint');
    if (label) { label.textContent = hint; label.hidden = !hint; }
    if (row) row.setAttribute('aria-label', hint ? item.label + ', ' + hint : item.label);
  }

  updateSearchResults(items: PopupItem[]) {
    if (!this.searchEl || !this.listEl) return;
    const selected = this.items[this.selectedIdx];
    const scrollTop = this.listEl.scrollTop;
    this.allItems = items;
    this.items = filterPopupItems(items, this.searchEl.value);
    this.selectedIdx = this.items.findIndex(item => selected && (selected.key !== undefined ? item.key === selected.key : item.label === selected.label));
    if (selected && this.selectedIdx < 0) this.selectedIdx = this.items.findIndex(item => !item.alwaysVisible);
    this.render();
    this.listEl.scrollTop = scrollTop;
    this.positionAtAnchor();
  }

  hide() {
    this.hintController?.abort();
    this.hintController = null;
    this.open = false;
    this.anchor?.setAttribute('aria-expanded', 'false');
    this.anchor = null;
    if (this.positionFrame !== null) this.ownerWindow?.cancelAnimationFrame(this.positionFrame);
    this.positionFrame = null;
    this.items = [];
    this.allItems = [];
    this.itemEls = [];
    this.searchEl = null;
    this.listEl = null;
    this.options = {};
    this.removeOutsideHandler();
    this.removeKeyHandler();
    // A closed menu must not retain a detached window or setting-row callbacks.
    this.el?.remove();
    this.el = null;
    this.ownerDocument = null;
    this.ownerWindow = null;
  }

  /** Body-level popups are shared visual chrome. Only one should ever be
   *  visible; otherwise model/context/slash menus can visually overlap. */
  private hidePeers(ownerDocument: Document) {
    for (const popup of Popup.instances) {
      if (popup !== this) popup.hide();
    }
    for (const node of Array.from(ownerDocument.querySelectorAll<HTMLElement>('.nc-popup'))) {
      if (node !== this.el) setStyle(node, { display: 'none' });
    }
  }

  isOpen() { return this.open; }
  /** The DOM element this popup is currently anchored to (set on show()).
   *  Callers compare it via identity to implement click-the-same-trigger-to-
   *  toggle semantics: if the anchor matches, hide; otherwise show with
   *  the new anchor. */
  currentAnchor(): HTMLElement | null { return this.anchor; }

  onKey(e: KeyboardEvent): boolean {
    if (!this.isOpen()) return false;
    if (this.options.panel) {
      if (e.key !== 'Escape') return false;
      const anchor = this.anchor;
      this.hide();
      anchor?.focus();
      return true;
    }
    if (e.key === 'Tab' && this.searchEl) {
      const anchor = this.anchor;
      this.hide();
      anchor?.focus();
      return false;
    }
    if (e.key === 'ArrowDown') {
      this.selectRow(Math.min(this.items.length - 1, this.selectedIdx + 1));
      this.scrollSelectedIntoView(); return true;
    }
    if (e.key === 'ArrowUp') {
      this.selectRow(this.selectedIdx < 0 ? this.items.length - 1 : Math.max(0, this.selectedIdx - 1));
      this.scrollSelectedIntoView(); return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (this.searchEl?.value.trim() && this.selectedIdx < 0) return true;
      const it = this.items[this.selectedIdx >= 0 ? this.selectedIdx : 0];
      if (it) {
        const res = it.onSelect();
        this.hide();
        if (res) void Promise.resolve(res).catch(() => {});
      }
      return true;
    }
    if (e.key === 'Escape') {
      const anchor = this.searchEl ? this.anchor : null;
      this.hide();
      anchor?.focus();
      return true;
    }
    return false;
  }

  /** Document-level key handler so the popup responds to ↑/↓/Enter/Esc when
   *  the user opens it from a pill button (the textarea isn't focused in that
   *  case, so the textarea's keydown bridge to onKey() wouldn't fire). Capture
   *  phase + stopPropagation prevents the textarea from also consuming the
   *  same arrow key for caret movement. */
  private installKeyHandler() {
    this.removeKeyHandler();
    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.isOpen()) return;
      // IME composition — let the input method handle Enter / arrows.
      if (e.isComposing || legacyKeyCode(e) === 229) return;
      if (this.onKey(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    this.ownerDocument?.addEventListener('keydown', this.keyHandler, true);
  }
  private removeKeyHandler() {
    if (this.keyHandler) {
      this.ownerDocument?.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = null;
    }
  }

  private installOutsideHandler() {
    this.removeOutsideHandler();
    this.outsideClickHandler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (this.el?.contains(t)) return;
      if (this.anchor && this.anchor.contains(t)) return;
      this.hide();
    };
    const ownerDocument = this.ownerDocument;
    const handler = this.outsideClickHandler;
    this.outsideTimer = this.ownerWindow?.setTimeout(() => {
      this.outsideTimer = null;
      if (this.open && this.outsideClickHandler === handler) {
        ownerDocument?.addEventListener('mousedown', handler);
      }
    }, 0) ?? null;
  }
  private removeOutsideHandler() {
    if (this.outsideTimer !== null) this.ownerWindow?.clearTimeout(this.outsideTimer);
    this.outsideTimer = null;
    if (this.outsideClickHandler) {
      this.ownerDocument?.removeEventListener('mousedown', this.outsideClickHandler);
      this.outsideClickHandler = null;
    }
  }

  private selectRow(index: number) {
    if (index === this.selectedIdx) return;
    const previous = this.itemEls[this.selectedIdx], next = this.itemEls[index];
    previous?.classList.remove('selected');
    previous?.setAttribute('aria-selected', 'false');
    this.selectedIdx = index;
    next?.classList.add('selected');
    next?.setAttribute('aria-selected', 'true');
    if (next) this.searchEl?.setAttribute('aria-activedescendant', next.id);
    else this.searchEl?.removeAttribute('aria-activedescendant');
  }

  private scrollSelectedIntoView() {
    const target = this.itemEls[this.selectedIdx];
    if (target) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private updateEmptyState() {
    const parent = this.listEl ?? this.el;
    if (!parent || (!this.searchEl && !this.options.emptyText)) return;
    const empty = parent.querySelector('.nc-popup-empty');
    if (this.items.some(item => !item.alwaysVisible)) empty?.remove();
    else if (!empty) el('div', { className: 'nc-popup-empty', text: this.options.emptyText ?? '', parent, attrs: { role: 'status' } });
  }

  private render() {
    const popup = this.listEl ?? this.el;
    if (!popup) return;
    clear(popup);
    this.itemEls = [];
    this.updateEmptyState();
    let lastSection: string | undefined;
    this.items.forEach((it, i) => {
      if (it.section && it.section !== lastSection) {
        el('div', { className: 'nc-popup-section', text: it.section, parent: popup, attrs: { role: 'presentation' } });
        lastSection = it.section;
      }
      this.itemEls.push(this.createRow(it, i, popup));
    });
    const selected = this.itemEls[this.selectedIdx];
    if (selected && this.searchEl) this.searchEl.setAttribute('aria-activedescendant', selected.id);
    else this.searchEl?.removeAttribute('aria-activedescendant');
  }

  private createRow(it: PopupItem, i: number, popup: HTMLElement): HTMLElement {
    const row = el('div', {
      className: 'nc-popup-item'
        + (i >= 0 && i === this.selectedIdx ? ' selected' : '')
        + (it.checked ? ' checked' : '')
        + (it.danger ? ' danger' : ''),
      parent: popup,
    });
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i >= 0 && i === this.selectedIdx));
    if (this.listEl) row.id = `${this.listEl.id}-${i}`;
    row.setAttribute('aria-label', it.hint ? `${it.label}, ${it.hint}` : it.label);
    row.tabIndex = -1;
    row.addEventListener('mousemove', () => {
      this.selectRow(this.itemEls.indexOf(row));
    });
    row.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const res = it.onSelect();
      this.hide();
      // If async, swallow so a thrown rejection doesn't surface as an unhandled promise.
      if (res) void Promise.resolve(res).catch(() => {});
    });

    // Leading column: ✓ when checked, else icon (if provided), else spacer.
    const lead = el('span', { className: 'nc-popup-icon', parent: row });
    if (it.checked && !it.trailingCheck) {
      setTrustedSvg(lead, `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`);
      lead.classList.add('nc-popup-check');
    } else if (it.iconSvg) {
      const glyph = it.iconClass ? el('span', { className: it.iconClass, parent: lead }) : lead;
      if (it.iconColor) setStyle(glyph, { color: it.iconColor });
      setTrustedSvg(glyph, it.iconSvg);
    }
    el('span', { className: 'nc-popup-label', text: it.label, parent: row });
    if (it.hint || it.readHint) {
      const hint = el('span', { className: 'nc-popup-hint', text: it.hint, parent: row });
      hint.hidden = !it.hint;
    }
    if (it.checked && it.trailingCheck) el('span', { className: 'nc-popup-trailing-check', text: '✓', parent: row, attrs: { 'aria-hidden': 'true' } });
    return row;
  }
}
