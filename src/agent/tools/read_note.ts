import { errorMessage } from '../../utils/unknown_data';
import { TFile } from 'obsidian';
import { setStyle } from '../../utils/dom';
import { formatNoteRead } from '../../utils/note_read';
import { assertVaultPath, buildTool, normalizePathFields, toolSuccess, toolFailure, type ToolImpl } from './_shared';

function inputRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

export function formatCompactOutgoingLinks(
  links: readonly { link: string; displayText?: string }[],
  resolve: (link: string) => string | null,
  limit: number,
): string {
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const link of links) {
    const target = resolve(link.link) ?? link.link;
    const key = `${link.link}\u0000${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const label = link.displayText?.trim();
    rows.push(`- [[${link.link}]]${label && label !== link.link ? ` (${label})` : ''} -> ${target}`);
    if (rows.length >= limit) break;
  }
  return rows.length > 0 ? `\n\nOutgoing links (${rows.length}):\n${rows.join('\n')}` : '\n\nOutgoing links: none';
}

export const readNote: ToolImpl = buildTool({
  isReadOnly: () => true,
  isConcurrencySafe: () => true,
  isDestructive: () => false,
  searchHint: 'read full content of vault note',
  backfillObservableInput: normalizePathFields(['path']),
  // read_note manages its own caps (50k chars / 5k lines) — disable the agent
  // loop's generic persistence path; the file would be a redundant copy on disk.
  maxResultSizeChars: Infinity,
  // Show a compact "X lines · Y chars" header + a heading tree pulled from
  // the markdown body (h1–h3 only) before the raw <pre>. Keeps the card
  // scannable when the file is large.
  renderToolResultMessage(result) {
    if (result.startsWith('Error')) return null;
    // Result format: "Path: foo.md  (123 lines, 4567 chars)\n\n---\n<body>"
    const m = result.match(/^Path:\s+(.+?)\s+\((\d+)\s+lines,\s+(\d+)\s+chars\)/);
    if (!m) return null;       // fall back to default <pre> on parse failure
    const path = m[1], totalLines = m[2], totalChars = m[3];
    const bodyStart = result.indexOf('---\n');
    const body = bodyStart >= 0 ? result.slice(bodyStart + 4) : result;

    // Extract h1–h3 lines for the tree.
    const headings: { level: number; text: string }[] = [];
    for (const line of body.split('\n')) {
      const h = line.match(/^(#{1,3})\s+(.+)$/);
      if (h) headings.push({ level: h[1].length, text: h[2].trim() });
      if (headings.length >= 20) break;
    }

    const wrap = activeWindow.createDiv();
    setStyle(wrap, { padding: '6px 10px' });
    setStyle(wrap, { fontSize: '12px' });
    setStyle(wrap, { lineHeight: '1.5' });

    const header = activeWindow.createDiv();
    setStyle(header, { fontWeight: '600' });
    setStyle(header, { marginBottom: '6px' });
    header.textContent = `📄 ${path}  ·  ${totalLines} lines  ·  ${totalChars} chars`;
    wrap.appendChild(header);

    if (headings.length > 0) {
      const tree = activeWindow.createDiv();
      setStyle(tree, { padding: '4px 0 6px 0' });
      setStyle(tree, { opacity: '0.85' });
      setStyle(tree, { fontSize: '11px' });
      for (const h of headings) {
        const item = activeWindow.createDiv();
        setStyle(item, { paddingLeft: `${(h.level - 1) * 12}px` });
        item.textContent = `${'  '.repeat(h.level - 1)}${'#'.repeat(h.level)} ${h.text}`;
        tree.appendChild(item);
      }
      wrap.appendChild(tree);
    }

    // Body in a collapsible details — keeps the card height bounded.
    const det = activeWindow.createEl('details');
    const sum = activeWindow.createEl('summary');
    sum.textContent = 'Full body';
    setStyle(sum, { cursor: 'pointer' });
    setStyle(sum, { fontSize: '11px' });
    setStyle(sum, { opacity: '0.7' });
    det.appendChild(sum);
    const pre = activeWindow.createEl('pre');
    setStyle(pre, { fontSize: '11px' });
    setStyle(pre, { margin: '4px 0 0 0' });
    setStyle(pre, { maxHeight: '400px' });
    setStyle(pre, { overflow: 'auto' });
    pre.textContent = body.slice(0, 20_000);
    det.appendChild(pre);
    wrap.appendChild(det);
    return wrap;
  },
  describe: a => `read ${a.path}${a.start_line ? ` lines ${a.start_line}-${a.end_line ?? '...'}` : ''}`,
  spec: {
    name: 'read_note',
    description: 'Read a known vault file. Long Markdown: outline first, then section or line range. Default content: 50,000 chars / 5,000 lines. Outlines contain no body evidence. Skip content already attached.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Vault-relative path.' },
        mode: { type: 'string', enum: ['content', 'outline', 'section'], description: 'Default content. outline: 100 headings / 8k chars, paginate via start_line. section includes nested subsections.' },
        heading: { type: 'string', minLength: 1, description: 'Exact unique title for section. For duplicates, use content with line ranges.' },
        start_line: { type: 'integer', minimum: 1, description: '1-based first line; default 1.' },
        end_line: { type: 'integer', minimum: 1, description: 'Inclusive last line; overrides max_lines.' },
        max_lines: { type: 'integer', minimum: 1, maximum: 5_000, description: 'Range size; default 200.' },
        include_outgoing_links: { type: 'boolean', description: 'Append links; default false.' },
        outgoing_link_limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Link limit; default 12.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  run: async (app, args) => {
    let path: string;
    try { path = assertVaultPath(args.path); }
    catch (e: unknown) { return toolFailure('INVALID_PATH', `Error: ${errorMessage(e)}`); }
    const f = app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) return toolFailure('FILE_NOT_FOUND', `Error: file not found: ${path}`);
    try {
      const text = await app.vault.read(f);
      const input = inputRecord(args);
      const mode = input.mode;
      if (mode !== undefined && mode !== 'content' && mode !== 'outline' && mode !== 'section') {
        return toolFailure('INVALID_MODE', 'Error: mode must be content, outline or section.');
      }
      if ((mode === 'outline' || mode === 'section') && !['md', 'markdown'].includes(f.extension.toLowerCase())) {
        return toolFailure('INVALID_MODE', 'Error: outline and section modes require Markdown. Use content mode for other text files.');
      }
      const body = formatNoteRead(path, text, {
        mode: mode === 'outline' || mode === 'section' ? mode : 'content',
        heading: typeof input.heading === 'string' ? input.heading : undefined,
        startLine: optionalNumber(input.start_line),
        endLine: optionalNumber(input.end_line),
        maxLines: optionalNumber(input.max_lines),
      });
      if (input.include_outgoing_links !== true) return toolSuccess(body);
      const limit = optionalNumber(input.outgoing_link_limit) ?? 12;
      const links = app.metadataCache.getFileCache(f)?.links ?? [];
      return toolSuccess(body + formatCompactOutgoingLinks(
        links,
        link => app.metadataCache.getFirstLinkpathDest(link, path)?.path ?? null,
        limit,
      ));
    } catch (error: unknown) {
      return toolFailure('READ_FAILED', `Error: ${errorMessage(error)}`);
    }
  },
});
