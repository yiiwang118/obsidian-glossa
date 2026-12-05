export interface NoteHeading {
  title: string;
  level: number;
  startLine: number;
  endLine: number;
}

/** Source-based ATX/Setext outline. Never use a possibly stale metadata cache
 * to choose which body to send to the model. Line numbers remain 1-based. */
export function noteOutline(text: string): NoteHeading[] {
  const lines = text.split('\n');
  const headings: NoteHeading[] = [];
  let fence = '';
  let frontmatter = /^\uFEFF?---\s*$/.test(lines[0] ?? '');
  let comment = false;
  let noteComment = false;
  let rawHtml = '';
  let math = false;
  let previousPlain = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (frontmatter) {
      if (i > 0 && /^(?:---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      previousPlain = false;
      continue;
    }
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = '';
      previousPlain = false;
      continue;
    }
    if (noteComment || line.includes('%%')) {
      if ((line.match(/%%/g)?.length ?? 0) % 2 === 1) noteComment = !noteComment;
      previousPlain = false;
      continue;
    }
    if (rawHtml) {
      if (line.toLowerCase().includes(`</${rawHtml}>`)) rawHtml = '';
      previousPlain = false;
      continue;
    }
    if (comment || line.includes('<!--')) {
      // Conservatively skip mixed comment/text lines too.
      comment = line.lastIndexOf('<!--') > line.lastIndexOf('-->') || (comment && !line.includes('-->'));
      previousPlain = false;
      continue;
    }
    if (/^\s*\$\$\s*$/.test(line)) { math = !math; previousPlain = false; continue; }
    if (math) { previousPlain = false; continue; }
    const html = /^ {0,3}<(pre|script|style|textarea)(?:\s|>)/i.exec(line);
    if (html) {
      if (!line.toLowerCase().includes(`</${html[1].toLowerCase()}>`)) rawHtml = html[1].toLowerCase();
      previousPlain = false;
      continue;
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (open) { fence = open[1]; previousPlain = false; continue; }
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*?)|[ \t]*)$/.exec(line);
    if (atx) {
      const title = (atx[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      headings.push({ title, level: atx[1].length, startLine: i + 1, endLine: lines.length });
      previousPlain = false;
      continue;
    }
    const setext = previousPlain && /^ {0,3}(=+|-+)[ \t]*$/.exec(line);
    if (setext) {
      headings.push({ title: lines[i - 1].trim(), level: setext[1][0] === '=' ? 1 : 2, startLine: i, endLine: lines.length });
      previousPlain = false;
      continue;
    }
    previousPlain = !!line.trim() && !/^(?: {4}|\t| {0,3}(?:>|[-+*]\s|\d+[.)]\s|<|%%|[-*_]{3,}\s*$))/.test(line);
  }
  const parents: NoteHeading[] = [];
  for (const heading of headings) {
    while (parents.length && parents[parents.length - 1].level >= heading.level) {
      const previous = parents.pop();
      if (previous) previous.endLine = heading.startLine - 1;
    }
    parents.push(heading);
  }
  return headings;
}
