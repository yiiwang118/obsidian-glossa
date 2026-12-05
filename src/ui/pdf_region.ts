import { FileView, Notice, TFile, type App } from 'obsidian';
import { bi } from '../utils/i18n';
import { setStyle, uid } from '../utils/dom';
import { selectionSuffix, validRegion, type PdfAnchor } from '../utils/selection_anchor';
import type { ContextItem } from '../types';

const pageCanvas = (page: HTMLElement) => page.querySelector<HTMLCanvasElement>('.canvasWrapper canvas');
const rotation = (page: HTMLElement) => Number(page.querySelector<HTMLElement>('[data-main-rotation]')?.dataset.mainRotation ?? 0);

function paint(box: HTMLElement, rect: number[]) {
  const [l, t, r, b] = rect;
  setStyle(box, { left: l * 100 + '%', top: t * 100 + '%', width: (r-l)*100+'%', height: (b-t)*100+'%' });
}

export async function revealPdf(app: App, a: PdfAnchor) {
  const file = app.vault.getAbstractFileByPath(a.path);
  if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'pdf' || !Number.isSafeInteger(a.page) || a.page < 1) {
    new Notice(bi('PDF source unavailable.', '找不到原 PDF。')); return;
  }
  const same = file.stat.mtime === a.modified;
  const subpath = '#page=' + a.page + (same ? selectionSuffix(a.selection) : '');
  const leaf = app.workspace.getLeavesOfType('pdf').find(x => (x.view as FileView).file === file) ?? app.workspace.getLeaf('tab');
  await app.workspace.revealLeaf(leaf);
  await leaf.openFile(file, { active: true, eState: { subpath } });
  if (!same) { new Notice(bi('PDF changed. Opened the page only.', 'PDF 已更新，仅定位到原页。')); return; }
  if (!validRegion(a.rect)) return;
  for (let i = 0; i < 30; i++) {
    await new Promise<void>(resolve => window.setTimeout(resolve, 100));
    if ((leaf.view as FileView).file !== file || file.stat.mtime !== a.modified) return;
    const page = leaf.view.containerEl.querySelector<HTMLElement>('.page[data-page-number="' + a.page + '"]');
    if (!page || !pageCanvas(page)?.width) continue;
    if (rotation(page) !== a.rotation) break;
    const box = page.createDiv({ cls: 'glossa-pdf-region' });
    paint(box, a.rect);
    box.scrollIntoView({ block: 'center', inline: 'nearest' });
    window.setTimeout(() => box.remove(), 4500);
    return;
  }
  new Notice(bi('Region unavailable. Opened the page only.', '暂时无法标出选区，已定位到原页。'));
}

/** Capture only pixels from the rendered PDF page, never the desktop or other panes. */
export function pickPdfRegion(view: FileView, attach: (item: ContextItem) => void): () => void {
  const root = view.containerEl, doc = root.ownerDocument, file = view.file;
  const modified = file.stat.mtime;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let box: HTMLElement | undefined;
  const stop = () => { controller.abort(); box?.remove(); root.removeClass('glossa-pdf-picking'); window.clearTimeout(timer); };
  const timer = window.setTimeout(stop, 60000);
  root.addClass('glossa-pdf-picking');
  new Notice(bi('Drag a rectangle on one PDF page. Esc cancels.', '在 PDF 单页内拖动框选，Esc 取消。'));
  doc.addEventListener('keydown', e => { if (e.key === 'Escape') stop(); }, options);
  doc.addEventListener('pointercancel', stop, options);
  doc.addEventListener('pointerdown', e => {
    if (box || e.button !== 0) return;
    const page = (e.target as HTMLElement)?.closest<HTMLElement>('.page[data-page-number]');
    if (!page || !root.contains(page) || view.file !== file) { stop(); return; }
    const canvas = pageCanvas(page);
    if (!canvas?.width || !canvas.height) { stop(); return; }
    e.preventDefault(); e.stopPropagation();
    const rot = rotation(page);
    const point = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      return [clamp((event.clientX-bounds.left)/bounds.width), clamp((event.clientY-bounds.top)/bounds.height)];
    };
    const [x,y] = point(e);
    const region = (event: PointerEvent) => {
      const [u,v] = point(event);
      return [Math.min(x,u), Math.min(y,v), Math.max(x,u), Math.max(y,v)];
    };
    box = page.createDiv({ cls: 'glossa-pdf-region' });
    paint(box, region(e));
    doc.addEventListener('pointermove', event => { if (event.pointerId === e.pointerId) paint(box, region(event)); }, options);
    doc.addEventListener('pointerup', event => {
      if (event.pointerId !== e.pointerId) return;
      const rect = region(event);
      stop();
      if (!validRegion(rect) || !canvas.isConnected || file !== view.file || modified !== file.stat.mtime || rotation(page) !== rot) return;
      const [l,t,r,b] = rect, w = (r-l)*canvas.width, h = (b-t)*canvas.height;
      if (w < 4 || h < 4) return;
      const out = doc.win.createEl('canvas'), scale = Math.min(1, 1600 / Math.max(w,h));
      out.width = Math.max(1, Math.round(w*scale)); out.height = Math.max(1, Math.round(h*scale));
      try {
        out.getContext('2d').drawImage(canvas,l*canvas.width,t*canvas.height,w,h,0,0,out.width,out.height);
        const n = Number(page.dataset.pageNumber);
        attach({ id: uid(), kind: 'image', label: file.name + ' · p. ' + n, detail: file.path, content: out.toDataURL('image/png'),
          tokens: 0, pinned: false, pdfAnchor: { path: file.path, page: n, modified, rect, rotation: rot } });
      } catch { new Notice(bi('Could not capture this PDF page.', '无法截取此 PDF 页面。')); }
    }, options);
  }, options);
  return stop;
}
