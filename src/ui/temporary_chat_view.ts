import { errorMessage } from '../utils/unknown_data';
import { App, Component, ItemView, Modal, Notice, WorkspaceLeaf, normalizePath, type Menu, type ViewStateResult } from 'obsidian';
import type GlossaPlugin from '../main';
import type { ChatSession, Endpoint } from '../types';
import { SIDE_CHAT_LIMITS, TemporaryChat, sideChatBudget, sideChatMarkdown, type ChatExcerpt, type TemporaryMessage } from '../temporary_chat';
import { buildProvider } from '../providers/registry';
import { el, setStyle, setTrustedSvg, uid } from '../utils/dom';
import { bi, currentLanguage } from '../utils/i18n';
import { decorateCodeBlocks, renderInto, trimIncompleteMath } from '../utils/markdown';
import { applyChatFontVars, formatElapsed, reasoningLabel, thinkingLabel } from './chat_surface';
import { confirmModal } from './confirm_modal';
import { editProject } from './research_project';
import { revealPdf } from './pdf_region';
import { ICON } from './icons';

export const VIEW_TYPE_TEMPORARY_CHAT = 'glossa-temporary-chat';
const opening = new WeakMap<TemporaryChat, Promise<void>>();

/** API endpoints only: a CLI agent would bring its own tools and vault access. */
const apiEndpoints = (plugin: GlossaPlugin) => plugin.settings.endpoints.filter(endpoint => endpoint.kind === 'custom-api');

/** There is no model picker here. Questions go to the main chat's model; while that is
 *  a CLI, to the API endpoint the main chat used last, otherwise to the first one. */
export function temporaryChatEndpoint(plugin: GlossaPlugin): Endpoint | undefined {
  const endpoints = apiEndpoints(plugin), { activeEndpointId, lastApiEndpointId } = plugin.settings;
  return endpoints.find(item => item.id === activeEndpointId) ?? endpoints.find(item => item.id === lastApiEndpointId) ?? endpoints[0];
}

export async function openTemporaryChat(plugin: GlossaPlugin, session: ChatSession, excerpts: ChatExcerpt[] = []) {
  const chat = plugin.temporaryChats.forParent(session);
  chat.addExcerpts(excerpts);
  if (excerpts.some(excerpt => excerpt.truncated)) {
    const limit = SIDE_CHAT_LIMITS.excerpt.toLocaleString('en-US');
    new Notice(bi(`A quote longer than ${limit} characters keeps only its first ${limit}.`, `引用超过 ${limit} 字符，只保留前 ${limit} 字符。`), 6000);
  }
  const viewOf = (leaf: WorkspaceLeaf) => leaf.view instanceof TemporaryChatView && leaf.view.chat === chat ? leaf.view : null;
  const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE_TEMPORARY_CHAT).find(leaf => viewOf(leaf));
  if (existing) { await plugin.app.workspace.revealLeaf(existing); viewOf(existing)?.focusComposer(); return; }
  if (opening.has(chat)) { await opening.get(chat); return; }
  const pending = (async () => {
    let leaf: WorkspaceLeaf;
    try { leaf = plugin.app.workspace.openPopoutLeaf({ size: { width: 560, height: 740 } }); }
    catch { leaf = plugin.app.workspace.getLeaf('tab'); }
    try {
      await leaf.setViewState({ type: VIEW_TYPE_TEMPORARY_CHAT, active: true, state: { id: chat.id } });
      await plugin.app.workspace.revealLeaf(leaf);
      viewOf(leaf)?.focusComposer();
    } catch (error: unknown) { leaf.detach(); throw error; }
  })();
  opening.set(chat, pending);
  try { await pending; } finally { opening.delete(chat); }
}

/** Windows restored from a saved layout have nothing to show; close them instead of leaving empty panes. */
export function closeEndedTemporaryChats(app: App) {
  for (const leaf of app.workspace.getLeavesOfType(VIEW_TYPE_TEMPORARY_CHAT)) {
    if (!(leaf.view instanceof TemporaryChatView) || !leaf.view.chat) leaf.detach();
  }
}

interface MessageUI {
  message: TemporaryMessage;
  root: HTMLElement;
  body: HTMLElement;
  component?: Component;
  rendered?: string;
  phase?: string;
  timer?: number;
  rendering?: boolean;
  streaming?: boolean;
  // Assistant turns only, built like the main chat's.
  reasoning?: HTMLDetailsElement;
  reasoningTitle?: HTMLElement;
  reasoningBody?: HTMLElement;
  reasoningComponent?: Component;
  reasoningShown?: string;
  reasoningTimer?: number;
  reasoningRendering?: boolean;
  activity?: HTMLElement;
  activityTime?: HTMLElement;
  startedAt?: number;
  status?: HTMLElement;
  footer?: HTMLElement;
  footerKey?: string;
}

/** A trimmed copy of the main chat: the same messages, reasoning card and composer,
 *  without the model, mode or attachment controls. Save, clear and the source chat
 *  live in the window's own title bar and its ⋯ menu. */
export class TemporaryChatView extends ItemView {
  chat?: TemporaryChat;
  private unsubscribe?: () => void;
  private closed = true;
  private preparing = false;
  private lifecycle = 0;
  private composing = false;
  private syncTimer = 0;
  private ticker = 0;
  private fitFrame = 0;
  private inputObserver?: ResizeObserver;
  private review?: Modal;
  private saveAction?: HTMLElement;
  private clearAction?: HTMLElement;
  private messagesEl?: HTMLElement;
  private emptyEl?: HTMLElement;
  private omittedEl?: HTMLElement;
  private inputWrap?: HTMLElement;
  private noticeEl?: HTMLElement;
  private pendingEl?: HTMLElement;
  private input?: HTMLTextAreaElement;
  private send?: HTMLButtonElement;
  private keys = { pending: '', empty: '', notice: '', send: '' };
  private readonly messageUIs = new Map<string, MessageUI>();
  constructor(leaf: WorkspaceLeaf, private readonly plugin: GlossaPlugin) { super(leaf); }
  getViewType() { return VIEW_TYPE_TEMPORARY_CHAT; }
  getDisplayText() {
    const title = this.chat ? this.sourceTitle(this.chat) : '';
    return bi('Temporary chat', '临时聊天') + (title ? ` · ${title}` : '');
  }
  getIcon() { return 'message-circle-plus'; }
  // Obsidian saves view state in workspace.json. Never put excerpts, history or a recoverable ID there.
  getState(): Record<string, unknown> { return {}; }
  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const id = state && typeof state === 'object' && 'id' in state && typeof state.id === 'string' ? state.id : '';
    this.unsubscribe?.(); this.chat = this.plugin.temporaryChats.get(id);
    if (!this.closed) this.build();
    await super.setState({}, result);
  }
  async onOpen() {
    this.closed = false;
    // Title-bar actions are prepended, so this order shows Save before Clear.
    this.clearAction ??= this.addAction('eraser', bi('Clear', '清空'), () => { void this.clearChat(); });
    this.saveAction ??= this.addAction('file-down', bi('Save as note', '保存为笔记'), () => { void this.saveAsNote(); });
    this.build();
  }
  async onClose() {
    this.review?.close();
    this.closed = true; this.lifecycle++; this.preparing = false; this.unsubscribe?.(); this.chat?.stop();
    window.clearTimeout(this.syncTimer); this.syncTimer = 0;
    this.releaseInput(); this.stopTicker();
    this.clearMessageUIs(); this.contentEl.empty();
  }
  endSession() {
    this.review?.close();
    this.unsubscribe?.(); this.chat?.stop(); this.chat = undefined;
    if (!this.closed) this.build();
  }
  /** Settings changed: endpoints and the notice follow without rebuilding the transcript. */
  refresh() { this.sync(); }
  /** The Font size setting reaches every open Glossa view through this hook. */
  applyCssVars() { applyChatFontVars(this.contentEl, this.plugin.settings.reasoningFontSize); }
  focusComposer() {
    if (this.closed || !this.input?.isConnected) return;
    this.input.focus();
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
  }

  onPaneMenu(menu: Menu, source: string) {
    super.onPaneMenu(menu, source);
    const chat = this.chat;
    if (!chat || this.closed) return;
    menu.addItem(item => item.setTitle(bi('Open the source chat', '打开来源主聊')).setIcon('message-square').onClick(() => { void this.openSource(); }));
    menu.addItem(item => item.setTitle(bi('Distill conclusions', '提炼结论')).setIcon('list-checks')
      .setDisabled(!this.canSave(chat)).onClick(() => { void this.run('summary'); }));
    menu.addItem(item => item.setTitle(bi('Save as note', '保存为笔记')).setIcon('file-down').setDisabled(!this.canSave(chat)).onClick(() => { void this.saveAsNote(); }));
    menu.addItem(item => item.setTitle(bi('Clear', '清空')).setIcon('eraser').setDisabled(!this.canClear(chat)).onClick(() => { void this.clearChat(); }));
  }

  private sourceTitle(chat: TemporaryChat) { return this.plugin.store?.loadedSession(chat.parentId)?.title || chat.parentTitle; }
  private canSave(chat: TemporaryChat) { return !chat.busy && !this.preparing && chat.messages.length > 0; }
  private canClear(chat: TemporaryChat) { return !chat.busy && !this.preparing && (!chat.fresh || !!chat.draft); }
  private clearMessageUIs() { for (const [id, ui] of [...this.messageUIs]) this.dropMessageUI(id, ui); }
  private dropMessageUI(id: string, ui: MessageUI) {
    window.clearTimeout(ui.timer); window.clearTimeout(ui.reasoningTimer);
    if (ui.component) this.removeChild(ui.component);
    if (ui.reasoningComponent) this.removeChild(ui.reasoningComponent);
    ui.root.remove();
    this.messageUIs.delete(id);
  }

  private build() {
    this.lifecycle++; this.preparing = false;
    this.unsubscribe?.(); this.unsubscribe = undefined;
    this.releaseInput(); this.stopTicker();
    this.clearMessageUIs(); this.keys = { pending: '', empty: '', notice: '', send: '' }; this.omittedEl = undefined;
    // The main chat's root class, so its message, reasoning and composer styles apply unchanged.
    const root = this.contentEl; root.empty(); root.addClass('glossa-view', 'nc-temporary-chat');
    this.applyCssVars();
    const chat = this.chat;
    this.syncActions();
    if (!chat) {
      const ended = el('div', { className: 'nc-side-ended', parent: root });
      el('p', { text: bi('This temporary chat has ended. Temporary chats live in memory only and are cleared when Glossa reloads.', '这段临时聊天已结束。临时聊天只存在内存里，Glossa 重新加载后会清空。'), parent: ended });
      el('button', { text: bi('Close', '关闭'), type: 'button', parent: ended, onClick: () => this.leaf.detach() });
      return;
    }
    // No aria-label on containers: Obsidian shows one as a hover tooltip over the box below.
    this.messagesEl = el('div', { className: 'nc-messages', parent: root });
    this.emptyEl = el('div', { className: 'nc-side-empty', parent: this.messagesEl });
    const composer = this.inputWrap = el('div', { className: 'nc-input-wrap', parent: root });
    this.noticeEl = el('div', { className: 'nc-side-notice', parent: composer });
    this.pendingEl = el('div', { className: 'nc-side-pending', parent: composer });
    const inputId = `glossa-temporary-input-${uid()}`;
    el('label', { className: 'nc-sr-only', text: bi('Temporary chat question', '临时聊天问题'), parent: composer, attrs: { id: `${inputId}-label`, for: inputId } });
    const input = this.input = el('textarea', { className: 'nc-input', parent: composer, attrs: { id: inputId, maxlength: String(SIDE_CHAT_LIMITS.prompt), 'aria-labelledby': `${inputId}-label` } });
    input.value = chat.draft;
    input.oninput = () => { chat.draft = input.value; this.fitInput(); this.syncComposer(chat); this.syncActions(); };
    input.addEventListener('compositionstart', () => { this.composing = true; });
    input.addEventListener('compositionend', () => { this.composing = false; });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && chat.busy) { event.preventDefault(); chat.stop(); return; }
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || this.composing) return;
      event.preventDefault();
      if (!chat.busy) void this.run('send');
    });
    const footer = el('div', { className: 'nc-input-footer', parent: composer });
    this.send = el('button', { type: 'button', className: 'nc-submit-btn', parent: footer });
    this.send.onclick = () => { if (chat.busy) chat.stop(); else void this.run('send'); };
    // A popout lays out after it opens; measure the box again whenever its width settles.
    let width = -1;
    this.inputObserver = new (input.win as Window & { ResizeObserver: typeof ResizeObserver }).ResizeObserver(() => {
      if (input.clientWidth !== width) { width = input.clientWidth; this.fitInput(); }
    });
    this.inputObserver.observe(input);
    this.unsubscribe = chat.subscribe(() => this.scheduleSync());
    this.sync();
    this.fitInput();
  }

  /** Streaming notifies on every chunk; the window redraws at most every 50 ms. */
  private scheduleSync() {
    if (this.syncTimer || this.closed) return;
    this.syncTimer = window.setTimeout(() => { this.syncTimer = 0; this.sync(); }, 50);
  }

  private sync() {
    const chat = this.chat;
    if (this.closed || !chat || !this.messagesEl) return;
    const stick = this.nearBottom();
    this.syncActions();
    this.renderEmpty(chat);
    this.renderNotice();
    this.renderPending(chat);
    const ids = new Set(chat.messages.map(message => message.id));
    for (const [id, ui] of [...this.messageUIs]) if (!ids.has(id)) this.dropMessageUI(id, ui);
    chat.messages.forEach((message, index) => this.syncMessage(chat, message, index === chat.messages.length - 1));
    this.syncOmitted(chat);
    this.syncComposer(chat);
    if (stick) this.scrollToBottom();
  }

  /** A line under the oldest turns once they no longer fit the model's context. */
  private syncOmitted(chat: TemporaryChat) {
    const count = chat.omittedTurns;
    // Turns are question–answer pairs, so the last omitted one ends at message 2n − 1.
    const anchor = count ? this.messageUIs.get(chat.messages[count * 2 - 1]?.id ?? '')?.root : undefined;
    if (!anchor) { this.omittedEl?.remove(); return; }
    this.omittedEl ??= el('div', { className: 'nc-side-omitted', parent: this.messagesEl });
    this.omittedEl.textContent = bi(`The ${count} earlier turn${count === 1 ? '' : 's'} above no longer fit the model's context and are not sent`, `以上 ${count} 轮已超出模型上下文，不再发送`);
    if (anchor.nextSibling !== this.omittedEl) anchor.after(this.omittedEl);
  }

  private syncActions() {
    const chat = this.chat;
    const state: Array<[HTMLElement | undefined, boolean]> = [[this.saveAction, !!chat && this.canSave(chat)], [this.clearAction, !!chat && this.canClear(chat)]];
    for (const [action, enabled] of state) {
      if (!action) continue;
      (action as HTMLButtonElement).disabled = !enabled;
      action.setAttribute('aria-disabled', String(!enabled));
    }
  }

  private renderEmpty(chat: TemporaryChat) {
    const noEndpoint = !temporaryChatEndpoint(this.plugin);
    const key = JSON.stringify([chat.messages.length > 0, chat.pending.length > 0, noEndpoint]);
    if (key === this.keys.empty) return;
    this.keys.empty = key;
    this.emptyEl.empty();
    this.emptyEl.hidden = chat.messages.length > 0 || noEndpoint;
    el('p', { parent: this.emptyEl, text: chat.pending.length
      ? bi('Replies stay in this window and are not added to the main chat.', '回答只留在这个窗口，不会写进主聊。')
      : bi('Select text in the main chat and choose “Add to temporary chat”, or just ask.', '在主聊选中文字后右键选择“添加到临时聊天”，或直接提问。') });
  }

  /** Without an API endpoint nothing can be asked; say so right above the box. */
  private renderNotice() {
    const noEndpoint = !temporaryChatEndpoint(this.plugin);
    const key = String(noEndpoint);
    if (key === this.keys.notice) return;
    this.keys.notice = key;
    this.noticeEl.empty();
    this.noticeEl.hidden = !noEndpoint;
    if (!noEndpoint) return;
    el('span', { text: bi('Temporary chat needs an API endpoint. CLI endpoints such as Codex or Claude Code are not used here.', '临时聊天需要一个 API 端点，不使用 Codex、Claude Code 等 CLI 端点。'), parent: this.noticeEl });
    el('button', { text: bi('Open settings', '打开设置'), type: 'button', parent: this.noticeEl, onClick: () => this.openSettings() });
  }

  private renderPending(chat: TemporaryChat) {
    const key = JSON.stringify(chat.pending.map(item => item.id));
    if (key === this.keys.pending) return;
    this.keys.pending = key;
    this.pendingEl.empty();
    this.pendingEl.hidden = !chat.pending.length;
    for (const excerpt of chat.pending) {
      const item = el('div', { className: 'nc-side-pending-item', parent: this.pendingEl });
      this.renderQuote(item, excerpt);
      // The main composer's own control for dropping an attached selection.
      const remove = el('button', { className: 'nc-selection-preview-close', type: 'button', parent: item, attrs: { 'aria-label': bi('Remove quote', '移除引用') } });
      setTrustedSvg(remove, ICON.x);
      remove.onclick = () => { chat.removeExcerpt(excerpt.id); this.sync(); this.focusComposer(); };
    }
  }

  /** A quote is one quiet line; clicking it shows the whole passage. */
  private renderQuote(parent: HTMLElement, excerpt: ChatExcerpt) {
    const quote = el('div', { className: 'nc-side-quote', parent, attrs: { role: 'button', tabindex: '0', 'aria-expanded': 'false' } });
    el('div', { className: 'nc-side-quote-text', text: excerpt.text, parent: quote });
    const toggle = () => {
      // Selecting text inside an open quote must not fold it.
      if (quote.ownerDocument.getSelection()?.isCollapsed === false) return;
      quote.setAttribute('aria-expanded', String(quote.classList.toggle('is-expanded')));
    };
    for (const anchor of excerpt.pdfAnchors ?? []) {
      const jump = el('button', { parent, type: 'button', className: 'nc-source-jump', title: anchor.path,
        text: bi('Source p. ', '来源页 ') + anchor.page });
      jump.onclick = () => { void revealPdf(this.app, anchor).catch(error => new Notice(errorMessage(error))); };
    }
    quote.onclick = toggle;
    quote.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); } };
  }

  private iconButton(parent: HTMLElement, icon: string, label: string, onClick: () => void) {
    const button = el('button', { className: 'nc-icon-action', type: 'button', parent, attrs: { 'aria-label': label } });
    setTrustedSvg(button, icon);
    button.onclick = onClick;
    return button;
  }

  /** The main chat's message markup, so its styles apply as they are. */
  private createMessageUI(message: TemporaryMessage): MessageUI {
    const root = el('div', { className: `nc-msg ${message.role}`, parent: this.messagesEl });
    if (message.role === 'user') {
      for (const excerpt of message.excerpts ?? []) this.renderQuote(root, excerpt);
      return { message, root, body: el('div', { className: 'nc-msg-body nc-side-plain', text: message.content, parent: root }) };
    }
    const role = el('div', { className: 'nc-msg-role', parent: root });
    setTrustedSvg(el('span', { className: 'nc-role-icon', parent: role }), ICON.bot);
    el('span', { className: 'nc-role-name', text: 'Glossa', parent: role });
    const reasoning = el('details', { className: 'nc-thinking-card nc-reasoning', parent: root });
    const summary = el('summary', { className: 'nc-thinking-summary', parent: reasoning });
    const ui: MessageUI = { message, root, reasoning, reasoningTitle: el('span', { parent: summary }), reasoningBody: el('div', { className: 'nc-thinking-body', parent: reasoning }), body: el('div', { className: 'nc-msg-body', parent: root }) };
    setStyle(reasoning, { display: 'none' });
    reasoning.addEventListener('toggle', () => this.queueReasoning(ui, 0));
    ui.activity = el('div', { className: 'nc-turn-activity', parent: root });
    el('span', { className: 'nc-turn-activity-dot', parent: ui.activity });
    el('span', { className: 'nc-turn-activity-text', text: thinkingLabel(), parent: ui.activity });
    ui.activityTime = el('span', { className: 'nc-turn-activity-time', parent: ui.activity });
    ui.status = el('div', { className: 'nc-side-status', parent: root });
    ui.footer = el('div', { className: 'nc-msg-footer', parent: root });
    return ui;
  }

  private syncMessage(chat: TemporaryChat, message: TemporaryMessage, last: boolean) {
    let ui = this.messageUIs.get(message.id);
    if (!ui) { ui = this.createMessageUI(message); this.messageUIs.set(message.id, ui); }
    ui.message = message;
    if (message.role === 'user') return;
    const streaming = message.status === 'streaming', finished = ui.streaming && !streaming;
    ui.streaming = streaming;
    ui.root.classList.toggle('streaming', streaming);
    this.syncActivity(ui, streaming && !message.content.trimStart());
    const reasoning = message.reasoning ?? '';
    setStyle(ui.reasoning, { display: reasoning ? '' : 'none' });
    ui.reasoningTitle.textContent = reasoningLabel(reasoning.length, streaming);
    // As in the main chat, finished thoughts fold away; a click opens them again.
    if (finished) ui.reasoning.open = false;
    else if (ui.reasoning.open) this.queueReasoning(ui, 300);
    if (ui.rendered !== message.content || ui.phase !== message.status) this.queueRender(ui, message, streaming ? 150 : 0);
    const retry = last && chat.canRetry;
    const key = JSON.stringify([message.status, message.error, message.retryError, message.truncated, retry, !!message.content.trim(), message.model]);
    if (key !== ui.footerKey) { ui.footerKey = key; this.renderFooter(ui, message, retry); }
  }

  /** Show the wait time until the first visible answer text arrives. */
  private syncActivity(ui: MessageUI, waiting: boolean) {
    ui.activity.classList.toggle('active', waiting);
    ui.activity.classList.toggle('thinking', waiting);
    if (!waiting) { ui.startedAt = undefined; ui.activityTime.textContent = ''; return; }
    ui.startedAt ??= Date.now();
    this.ticker ||= window.setInterval(() => this.tick(), 250);
  }
  private tick() {
    let live = false;
    for (const ui of this.messageUIs.values()) {
      if (ui.startedAt === undefined || !ui.activityTime) continue;
      live = true;
      ui.activityTime.textContent = formatElapsed(Date.now() - ui.startedAt);
    }
    if (!live) this.stopTicker();
  }
  private stopTicker() { window.clearInterval(this.ticker); this.ticker = 0; }

  private renderFooter(ui: MessageUI, message: TemporaryMessage, retry: boolean) {
    ui.status.empty(); ui.footer.empty();
    const note = message.status === 'error' ? message.error || bi('Request failed.', '请求失败。')
      : message.status === 'cancelled' ? bi('Stopped', '已停止')
      : message.retryError || (message.truncated ? bi('Hit the output limit, so this reply may be incomplete', '达到输出上限，回复可能不完整') : '');
    setStyle(ui.status, { display: note ? '' : 'none' });
    if (note) el('span', { className: `nc-side-note${message.status === 'error' ? ' is-error' : ''}`, text: note, parent: ui.status });
    if (message.status === 'error' && retry) el('button', { className: 'nc-side-retry', text: bi('Retry', '重试'), type: 'button', parent: ui.status, onClick: () => { void this.run('retry'); } });
    // Where the main chat shows the time: here, the model that answered.
    el('span', { className: 'nc-msg-time', text: message.model ?? '', parent: ui.footer });
    const actions = el('div', { className: 'nc-msg-actions', parent: ui.footer });
    if (message.content.trim()) this.iconButton(actions, ICON.insert, bi('Place in main composer', '放入主聊输入框'), () => { void this.placeInMain(message); });
    if (retry && message.status !== 'error') this.iconButton(actions, ICON.refresh, message.status === 'complete' ? bi('Regenerate', '重新生成') : bi('Retry', '重试'), () => { void this.run('retry'); });
  }

  /** Markdown renders off-screen and swaps in, so math and code never flash raw while streaming. */
  private async renderOffscreen(source: string, codeToolbar: boolean): Promise<{ component: Component; nodes: Node[] }> {
    const component = new Component();
    this.addChild(component);
    const staging = this.contentEl.win.createDiv();
    try {
      if (source.trim()) await renderInto(this.app, source, staging, component);
      // Obsidian's own copy button joins the same compact toolbar as in the main chat.
      if (codeToolbar) decorateCodeBlocks(staging, { labels: { copy: bi('Copy code', '复制代码') } });
    } catch {
      staging.empty(); staging.textContent = source;
    }
    return { component, nodes: Array.from(staging.childNodes) };
  }

  private queueRender(ui: MessageUI, message: TemporaryMessage, delay: number) {
    if (ui.rendering) return;
    if (ui.timer) { if (delay) return; window.clearTimeout(ui.timer); }
    ui.timer = window.setTimeout(() => { ui.timer = 0; void this.renderMessage(ui, message); }, delay);
  }

  private async renderMessage(ui: MessageUI, message: TemporaryMessage) {
    const content = message.content, phase = message.status;
    ui.rendering = true;
    const { component, nodes } = await this.renderOffscreen(phase === 'streaming' ? trimIncompleteMath(content) : content, true);
    ui.rendering = false;
    if (this.closed || this.messageUIs.get(message.id) !== ui) { this.removeChild(component); return; }
    const stick = this.nearBottom();
    ui.body.replaceChildren(...nodes);
    if (ui.component) this.removeChild(ui.component);
    ui.component = component; ui.rendered = content; ui.phase = phase;
    if (stick) this.scrollToBottom();
    if (message.content !== content || message.status !== phase) this.queueRender(ui, message, message.status === 'streaming' ? 150 : 0);
  }

  /** The reasoning card renders only while open, at most every 300 ms as it grows. */
  private queueReasoning(ui: MessageUI, delay: number) {
    if (ui.reasoningTimer || ui.reasoningRendering || !ui.reasoning.open) return;
    ui.reasoningTimer = window.setTimeout(() => { ui.reasoningTimer = 0; void this.renderReasoning(ui); }, delay);
  }

  private async renderReasoning(ui: MessageUI) {
    const content = ui.message.reasoning ?? '';
    if (!ui.reasoning.open || ui.reasoningShown === content) return;
    ui.reasoningRendering = true;
    const { component, nodes } = await this.renderOffscreen(ui.message.status === 'streaming' ? trimIncompleteMath(content) : content, false);
    ui.reasoningRendering = false;
    if (this.closed || this.messageUIs.get(ui.message.id) !== ui) { this.removeChild(component); return; }
    ui.reasoningBody.replaceChildren(...nodes);
    if (ui.reasoningComponent) this.removeChild(ui.reasoningComponent);
    ui.reasoningComponent = component; ui.reasoningShown = content;
    if ((ui.message.reasoning ?? '') !== content) this.queueReasoning(ui, 300);
  }

  private syncComposer(chat: TemporaryChat) {
    if (this.input.value !== chat.draft && !this.composing) { this.input.value = chat.draft; this.fitInput(); }
    // Read-only rather than disabled, so the caret stays in the box between questions.
    this.input.readOnly = this.preparing;
    this.input.placeholder = chat.pending.length ? bi('Ask about the quote…', '针对引用提问…') : chat.messages.length ? bi('Ask a follow-up…', '继续追问…') : bi('Ask a question…', '输入问题…');
    const stop = chat.busy;
    if (this.keys.send !== String(stop)) {
      const finished = this.keys.send === 'true';
      this.keys.send = String(stop);
      const label = stop ? bi('Stop (Esc)', '停止（Esc）') : bi('Send (Enter)', '发送（Enter）');
      this.send.empty();
      setTrustedSvg(el('span', { className: 'nc-btn-icon', parent: this.send }), stop ? ICON.stop : ICON.send);
      this.send.classList.toggle('stop', stop);
      this.send.setAttribute('aria-label', label);
      // The same ring as the main composer while a reply streams, and its brief "done" ping.
      this.inputWrap.classList.toggle('streaming', stop);
      if (finished && !stop) {
        this.inputWrap.classList.add('streamed');
        window.setTimeout(() => this.inputWrap?.classList.remove('streamed'), 900);
      }
    }
    this.send.disabled = this.preparing || (!stop && !temporaryChatEndpoint(this.plugin));
  }

  /** Grows with the question up to the stylesheet's max-height. Empty, the box keeps the
   *  stylesheet's own height, so a placeholder measured mid-layout cannot stretch it. */
  private fitInput() {
    const input = this.input;
    if (!input || this.fitFrame) return;
    this.fitFrame = input.win.requestAnimationFrame(() => {
      this.fitFrame = 0;
      if (!input.isConnected) return;
      setStyle(input, { height: '' });
      if (!input.value || !input.clientWidth) return;
      setStyle(input, { height: 'auto' });
      setStyle(input, { height: `${Math.min(input.scrollHeight, 240)}px` });
    });
  }
  private releaseInput() {
    this.inputObserver?.disconnect(); this.inputObserver = undefined;
    if (this.fitFrame) this.input?.win.cancelAnimationFrame(this.fitFrame);
    this.fitFrame = 0;
  }
  private nearBottom() { return !this.messagesEl || this.messagesEl.scrollHeight - this.messagesEl.scrollTop - this.messagesEl.clientHeight < 80; }
  private scrollToBottom() { if (this.messagesEl) this.messagesEl.scrollTop = this.messagesEl.scrollHeight; }

  private async run(kind: 'send' | 'retry' | 'summary') {
    const chat = this.chat;
    if (this.preparing || !chat || chat.busy || (kind === 'send' && !chat.draft.trim())) return;
    this.preparing = true; this.sync();
    const lifecycle = this.lifecycle;
    const prompt = chat.draft;
    try {
      const endpoint = temporaryChatEndpoint(this.plugin);
      if (!endpoint) throw new Error(bi('Add an API endpoint in Glossa settings first.', '请先在 Glossa 设置中添加 API 端点。'));
      const ready: Endpoint | null = await this.plugin.getDecryptedEndpoint(endpoint);
      if (this.closed || this.chat !== chat || this.lifecycle !== lifecycle) return;
      if (!ready) throw new Error(bi('Unlock the endpoint key first.', '请先解锁端点密钥。'));
      this.preparing = false;
      const options = { language: currentLanguage(), model: ready.model, modelLabel: ready.model || ready.label, budgetTokens: sideChatBudget(ready.model, this.plugin.settings.maxContextTokens) };
      const provider = buildProvider({ ...ready }, this.plugin.settings.globalProxy);
      if (kind === 'summary') {
        new Notice(bi('Distilling conclusions. Esc stops generation.', '正在提炼结论，可按 Esc 停止。'));
        const result = await chat.summarize(provider, options);
        if (result && !this.closed && this.chat === chat && this.lifecycle === lifecycle)
          this.reviewSummary(chat, result.text, result.omitted);
        return;
      }
      await (kind === 'retry' ? chat.retry(provider, options) : chat.send(provider, prompt, options));
    } catch (error: unknown) {
      if (!this.closed && this.lifecycle === lifecycle) new Notice(errorMessage(error), 6000);
    } finally { if (this.lifecycle === lifecycle) { this.preparing = false; this.sync(); } }
  }

  private reviewSummary(chat: TemporaryChat, text: string, omitted: number) {
    const modal = new Modal(this.app);
    this.review = modal;
    modal.setTitle(bi('Review conclusions', '核对结论'));
    if (omitted) modal.contentEl.createEl('p', { text: bi(`${omitted} incomplete or older exchanges omitted.`, `有 ${omitted} 轮未完成或超出上下文，未参与提炼。`) });
    const editor = modal.contentEl.createEl('textarea', { cls: 'nc-summary-editor', attr: { 'aria-label': bi('Conclusions', '结论') } });
    editor.value = text;
    const row = modal.contentEl.createDiv({ cls: 'modal-button-container' });
    const main = row.createEl('button', { text: bi('Place in main composer', '放入主聊输入框') });
    const save = row.createEl('button', { text: bi('Save as note', '保存为笔记') });
    const folderId = this.plugin.store.loadedSession(chat.parentId)?.folderId;
    if (folderId && this.plugin.store.listFolders().some(f => f.id === folderId && f.project?.enabled)) {
      const project = row.createEl('button', { text: bi('Project finding', '存为项目结论') });
      project.onclick = () => {
        if (editor.value.trim() && !save.disabled) editProject(this.plugin,folderId,()=>modal.close(),editor.value.trim(),this.sourceTitle(chat)+' · '+chat.parentId);
      };
    }
    const submit = async (note: boolean) => {
      const value = editor.value.trim();
      if (!value || this.closed || this.chat !== chat || save.disabled) return;
      main.disabled = save.disabled = editor.readOnly = true;
      try {
        if (note) {
          const folder = normalizePath(this.plugin.settings.chatsFolder || 'Chats');
          if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
          const path = normalizePath(folder + '/' + new Date().toISOString().replace(/[:.]/g, '-') + '_conclusions.md');
          await this.app.vault.create(path, value);
          new Notice(bi('Saved to ', '已保存到 ') + path);
        } else {
          await this.plugin.activateView();
          if (!await this.plugin.getView()?.placeInComposer(chat.parentId, value))
            throw new Error(bi('Cannot open source chat.', '无法打开来源主聊。'));
        }
        modal.close();
      } catch (error) { new Notice(errorMessage(error)); }
      finally { main.disabled = save.disabled = editor.readOnly = false; }
    };
    main.onclick = () => { void submit(false); };
    save.onclick = () => { void submit(true); };
    modal.onClose = () => { this.review = undefined; modal.contentEl.empty(); };
    modal.open();
  }

  private async clearChat() {
    const chat = this.chat;
    if (!chat || !this.canClear(chat)) return;
    // Quotes and a draft are cheap to redo; only a conversation asks first.
    if (chat.messages.length) {
      const confirmed = await confirmModal(this.app, { title: bi('Clear temporary chat?', '清空临时聊天？'), body: bi('Its messages, quotes and draft are removed from memory. The main conversation stays as it is.', '这段临时聊天的消息、引用和草稿会从内存中移除。主聊保持原样。'), confirmText: bi('Clear', '清空'), danger: true });
      if (!confirmed || this.closed || this.chat !== chat || chat.busy) return;
    }
    chat.clear();
    this.focusComposer();
  }

  private async saveAsNote() {
    const chat = this.chat;
    if (!chat || !this.canSave(chat)) return;
    const folder = normalizePath(this.plugin.settings.chatsFolder || 'Chats');
    const path = normalizePath(`${folder}/${new Date().toISOString().replace(/[:.]/g, '-')}_temporary-chat.md`);
    const content = sideChatMarkdown(chat, this.sourceTitle(chat));
    try {
      if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, content);
      new Notice(bi(`Saved to ${path}`, `已保存到 ${path}`));
    } catch (error: unknown) {
      new Notice(bi('Could not save the note: ', '保存笔记失败：') + (errorMessage(error)), 6000);
    }
  }

  private async openSource() {
    const chat = this.chat;
    if (!chat) return;
    await this.plugin.activateView();
    if (!await this.plugin.getView()?.openChat(chat.parentId)) new Notice(bi('The source conversation is no longer available.', '来源主聊已不存在或无法打开。'));
  }

  private async placeInMain(message: TemporaryMessage) {
    const chat = this.chat;
    if (!chat) return;
    await this.plugin.activateView();
    const view = this.plugin.getView();
    if (await view?.placeInComposer(chat.parentId, message.content.trim())) new Notice(bi('Placed in the main composer. Review it before sending.', '已放入主聊输入框，请检查后再发送。'));
  }

  private openSettings() {
    const settings = (this.app as App & { setting?: { open?(): void; openTabById?(id: string): void } }).setting;
    settings?.open?.();
    settings?.openTabById?.(this.plugin.manifest.id);
  }
}
