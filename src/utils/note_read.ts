import { noteOutline } from './note_outline';

export interface NoteReadOptions {
  mode?: 'content' | 'outline' | 'section';
  heading?: string;
  startLine?: number;
  endLine?: number;
  maxLines?: number;
}

export interface NoteReadLimits {
  maxChars: number;
  maxLines: number;
  defaultRangeLines: number;
}

export const DEFAULT_NOTE_READ_LIMITS: NoteReadLimits = {
  maxChars: 50_000,
  maxLines: 5_000,
  defaultRangeLines: 200,
};

function positiveInteger(value: number | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 1) throw new Error(`${label} must be a positive integer.`);
  return value;
}

/** Format exact note source, optionally narrowed to a 1-based inclusive line range. */
export function formatNoteRead(
  path: string,
  text: string,
  options: NoteReadOptions = {},
  limits: NoteReadLimits = DEFAULT_NOTE_READ_LIMITS,
): string {
  const totalLines = text.split('\n').length;
  const header = `Path: ${path}  (${totalLines} lines, ${text.length} chars)`;
  if (options.mode === 'outline') {
    if (options.heading !== undefined || options.endLine !== undefined || options.maxLines !== undefined) {
      throw new Error('outline accepts start_line for pagination, but not heading, end_line or max_lines.');
    }
    const start = positiveInteger(options.startLine, 'start_line') ?? 1;
    const headings = noteOutline(text).filter(h => h.startLine >= start);
    const rows: string[] = [];
    let chars = 0;
    for (const h of headings) {
      const row = `${'#'.repeat(h.level)} ${h.title.slice(0, 300)} — lines ${h.startLine}-${h.endLine}`;
      if (rows.length >= 100 || chars + row.length + 1 > Math.min(limits.maxChars, 8_000)) break;
      rows.push(row);
      chars += row.length + 1;
    }
    const next = headings[rows.length];
    return `${header}\nMode: outline (headings only; body not read)\n\n---\n` +
      (rows.join('\n') || '[No headings in this range; use content mode with line ranges.]') +
      (next ? `\n\n[outline truncated; next_start_line=${next.startLine}]` : '');
  }
  if (options.mode === 'section') {
    if (!options.heading?.trim()) throw new Error('section requires an exact heading title.');
    if (options.startLine !== undefined || options.endLine !== undefined || options.maxLines !== undefined) {
      throw new Error('section cannot be combined with line ranges. Use content mode for a precise range.');
    }
    const matches = noteOutline(text).filter(h => h.title === options.heading?.trim());
    if (!matches.length) throw new Error('Heading not found. Read the outline or use content mode with line ranges.');
    if (matches.length > 1) throw new Error(`Heading is ambiguous at lines ${matches.slice(0, 20).map(h => h.startLine).join(', ')}. Use content mode with an explicit line range.`);
    const h = matches[0];
    const end = Math.min(h.endLine, h.startLine + limits.maxLines - 1);
    const section = formatNoteRead(path, text, { startLine: h.startLine, endLine: end }, limits);
    return section.replace('\n\n---\n', `\nSection: ${JSON.stringify(h.title)}; source_lines=${h.startLine}-${h.endLine}\n\n---\n`);
  }
  if (options.heading !== undefined) throw new Error('heading requires mode=section.');
  const rangeRequested = options.startLine !== undefined || options.endLine !== undefined || options.maxLines !== undefined;
  if (!rangeRequested) return formatFullRead(header, text, totalLines, limits);

  const startLine = positiveInteger(options.startLine, 'start_line') ?? 1;
  const requestedEnd = positiveInteger(options.endLine, 'end_line');
  const requestedMax = positiveInteger(options.maxLines, 'max_lines') ?? limits.defaultRangeLines;
  if (startLine > totalLines) throw new Error(`start_line ${startLine} is beyond the file's ${totalLines} lines.`);
  if (requestedEnd !== undefined && requestedEnd < startLine) {
    throw new Error('end_line must be greater than or equal to start_line.');
  }
  const endLine = Math.min(requestedEnd ?? startLine + requestedMax - 1, totalLines);
  if (endLine - startLine + 1 > limits.maxLines) {
    throw new Error(`Requested range exceeds the ${limits.maxLines}-line limit.`);
  }

  const selected = text.split('\n').slice(startLine - 1, endLine);
  const returnedLines: string[] = [];
  let usedChars = 0;
  let partialLine = false;
  for (const line of selected) {
    const separatorSize = returnedLines.length > 0 ? 1 : 0;
    if (usedChars + separatorSize + line.length <= limits.maxChars) {
      returnedLines.push(line);
      usedChars += separatorSize + line.length;
      continue;
    }
    if (returnedLines.length === 0) {
      returnedLines.push(line.slice(0, limits.maxChars));
      partialLine = true;
    }
    break;
  }
  const body = returnedLines.join('\n');
  const returnedEnd = startLine + returnedLines.length - 1;
  let truncation = '';
  if (returnedLines.length < selected.length || partialLine) {
    truncation = `\n\n[range truncated at ${limits.maxChars.toLocaleString()} chars${partialLine ? ` within line ${startLine}` : ''}]`;
  }
  const hasMore = returnedEnd < totalLines;
  const rangeHeader = `Range: lines ${startLine}-${returnedEnd} of ${totalLines}; has_more_below=${hasMore}` +
    (hasMore ? `; next_start_line=${returnedEnd + 1}` : '');
  return `${header}\n${rangeHeader}\n\n---\n${body}${truncation}`;
}

function formatFullRead(
  header: string,
  text: string,
  totalLines: number,
  limits: NoteReadLimits,
): string {
  let body = text;
  let truncatedNote = '';
  if (body.length > limits.maxChars) {
    body = body.slice(0, limits.maxChars);
    truncatedNote = `\n\n[truncated at ${limits.maxChars.toLocaleString()} chars - file is ${text.length.toLocaleString()} chars total]`;
  }
  const lines = body.split('\n');
  if (lines.length > limits.maxLines) {
    body = lines.slice(0, limits.maxLines).join('\n');
    truncatedNote = `\n\n[truncated at ${limits.maxLines.toLocaleString()} lines - original had ${totalLines.toLocaleString()} lines]`;
  }
  return `${header}\n\n---\n${body}${truncatedNote}`;
}
