import type { Plugin } from 'obsidian';

const PDF_VIEW = '.pdf-container, .pdf-viewer, .pdfViewer, .workspace-leaf-content[data-type="pdf"]';
const SIDEBAR = '.mod-left-split, .mod-right-split, .workspace-drawer, .workspace-ribbon, .side-dock-ribbon, .sidebar-toggle-button, .glossa-view';
const SIDEBAR_POPOVER = '.nc-popup, .nc-history-popover, .menu, .suggestion-container, .modal-container';
const HIGHLIGHT = 'glossa-pdf-sidebar-selection';
type PaintRegistry = Pick<Map<string, Highlight>, 'set' | 'delete'>;

function elementOf(node: Node): Element | null {
  return node.nodeType === 1 ? node as Element : node.parentElement;
}

function selectedPdfRange(doc: Document): Range | null {
  const selection = doc.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const first = elementOf(range.startContainer)?.closest('.textLayer');
  const last = elementOf(range.endContainer)?.closest('.textLayer');
  const viewer = first?.closest(PDF_VIEW);
  return viewer && last && viewer === last.closest(PDF_VIEW) ? range : null;
}

function sameRange(a: Range, b: Range): boolean {
  return a.startContainer === b.startContainer && a.startOffset === b.startOffset
    && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
}

export function registerPdfSidebarHighlight(plugin: Plugin): void {
  const workspace = plugin.app.workspace;
  const documents = new Set<Document>();
  let lastPdfDoc: Document | null = null;
  let held: { doc: Document; range: Range; registry: PaintRegistry } | null = null;

  function clear() {
    held?.registry.delete(HIGHLIGHT);
    held = null;
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !event.target) return;
    const target = elementOf(event.target as Node);
    if (!target) return;
    const doc = target.ownerDocument;
    if (target.closest(PDF_VIEW)) {
      // A click on the PDF margin can leave the old native selection in place.
      // Release only the passage we kept. Shift-click still extends the native selection.
      const selection = held?.doc.getSelection();
      if (held && !event.shiftKey && selection?.rangeCount && sameRange(held.range, selection.getRangeAt(0))) {
        selection.removeAllRanges();
      }
      clear();
      lastPdfDoc = doc;
      return;
    }
    if (!target.closest(SIDEBAR)) {
      if (!target.closest(SIDEBAR_POPOVER)) {
        clear();
        lastPdfDoc = null;
      }
      return;
    }

    // Capture before the browser moves focus. Subsequent clicks in the sidebar
    // can have an empty selection or a selection of the sidebar's own text.
    const range = selectedPdfRange(doc) ?? (lastPdfDoc && lastPdfDoc !== doc ? selectedPdfRange(lastPdfDoc) : null);
    if (!range || (held && sameRange(held.range, range))) return;
    const sourceDoc = range.startContainer.ownerDocument;
    const win = sourceDoc.defaultView;
    const registry = win?.CSS?.highlights as (HighlightRegistry & PaintRegistry) | undefined;
    if (!registry || typeof win.Highlight !== 'function') return;
    clear();
    const copy = range.cloneRange();
    registry.set(HIGHLIGHT, new win.Highlight(copy));
    held = { doc: sourceDoc, range: copy, registry };
  }

  function listen(doc: Document) {
    if (documents.has(doc)) return;
    documents.add(doc);
    doc.addEventListener('pointerdown', onPointerDown, true);
  }
  function forget(doc: Document) {
    doc.removeEventListener('pointerdown', onPointerDown, true);
    documents.delete(doc);
    if (doc === lastPdfDoc) lastPdfDoc = null;
    if (doc === held?.doc) clear();
  }

  listen(workspace.containerEl.ownerDocument);
  workspace.iterateAllLeaves(leaf => listen(leaf.getContainer().doc));
  plugin.registerEvent(workspace.on('window-open', (_workspaceWindow, win) => listen(win.document)));
  plugin.registerEvent(workspace.on('window-close', (_workspaceWindow, win) => forget(win.document)));
  plugin.registerEvent(workspace.on('layout-change', () => {
    if (held && (held.range.collapsed || !held.range.startContainer.isConnected)) clear();
  }));
  plugin.register(() => documents.forEach(forget));
}
