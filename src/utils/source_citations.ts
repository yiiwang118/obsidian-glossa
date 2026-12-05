import { selectionSuffix } from './selection_anchor';

/** Obsidian's native Markdown links, with path characters encoded separately
 * from the PDF fragment. Do not turn an arbitrary path into an external URL. */
export function pdfPageCitation(path: string, page: number, selection?: number[]): string {
  if (!path || [...path].some(char => char.charCodeAt(0) < 32) || !Number.isSafeInteger(page) || page < 1) return '';
  const target = path.split('/').map(part => encodeURIComponent(part).replace(/[!'()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');
  return `[p. ${page}](<${target}#page=${page}${selectionSuffix(selection)}>)`;
}

/** Bound citation overhead, even for explicit full-document reads. Only callers
 * with actual extracted/rendered pages may supply page numbers here. */
export function pdfSourceReferences(path: string, pages: readonly number[]): string {
  const unique = [...new Set(pages.filter(page => Number.isSafeInteger(page) && page > 0))];
  const links = unique.slice(0, 24).map(page => pdfPageCitation(path, page)).filter(Boolean);
  if (!links.length) return '';
  return `Source pages (original PDF numbering): ${links.join(' · ')}` +
    (unique.length > 24 ? `\n[${unique.length - 24} further read pages omitted from this link list.]` : '') +
    '\nCite only evidence present in the returned text or page images; a page link alone is not evidence.';
}
