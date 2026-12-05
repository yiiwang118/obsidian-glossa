import type { TFile } from 'obsidian';

export interface PdfAnchor {
  path: string;
  page: number;
  modified: number;
  selection?: number[];
  rect?: number[];
  rotation?: number;
}

export function selectionSuffix(s?: number[]) {
  return Array.isArray(s) && s.length === 4 && s.every(n => Number.isSafeInteger(n) && n >= 0)
    && (s[2] > s[0] || (s[2] === s[0] && s[3] > s[1])) ? '&selection=' + s.join(',') : '';
}

export function validRegion(rect?: number[]): boolean {
  return Array.isArray(rect) && rect.length === 4 && rect.every(n => Number.isFinite(n) && n >= 0 && n <= 1)
    && rect[0] < rect[2] && rect[1] < rect[3];
}

function element(node: Node) { return node.nodeType === 1 ? node as HTMLElement : node.parentElement; }

/** Obsidian uses text-layer item indices and UTF-16 offsets, independent of zoom. */
export function pdfAnchor(range: Range, file: TFile): PdfAnchor | undefined {
  const page = element(range.startContainer)?.closest<HTMLElement>('.page[data-page-number]');
  const n = Number(page?.dataset.pageNumber);
  if (!Number.isSafeInteger(n) || n < 1) return;
  const anchor: PdfAnchor = { path: file.path, page: n, modified: file.stat.mtime };
  const endpoint = (node: Node, offset: number) => {
    const item = element(node)?.closest<HTMLElement>('.textLayer [data-idx]');
    if (!item || !page.contains(item) || !/^\d+$/.test(item.dataset.idx ?? '')) return [];
    const prefix = range.cloneRange();
    prefix.selectNodeContents(item);
    prefix.setEnd(node, offset);
    return [Number(item.dataset.idx), prefix.toString().length];
  };
  const s = [...endpoint(range.startContainer, range.startOffset), ...endpoint(range.endContainer, range.endOffset)];
  if (selectionSuffix(s)) anchor.selection = s;
  return anchor;
}
