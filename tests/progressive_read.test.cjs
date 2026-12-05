const path = require('path');

exports.run = async (t, load) => {
  const { noteOutline } = await load(path.resolve(__dirname, '../src/utils/note_outline.ts'));
  const { formatNoteRead } = await load(path.resolve(__dirname, '../src/utils/note_read.ts'));
  const source = ['---', 'title: example', '# yaml content', '---', '# Overview', 'overview body',
    '## Method', 'exact $x$ and [[Link]]', '### Detail', 'detail body', '```md', '# not a heading', '```',
    '## Result', 'result body', 'Conclusion', '==========', 'final body'].join('\n');
  const headings = noteOutline(source);
  t.eq(headings.map(h => [h.title, h.startLine, h.endLine]), [
    ['Overview',5,15], ['Method',7,13], ['Detail',9,13], ['Result',14,15], ['Conclusion',16,18],
  ], 'outline skips YAML and code and includes nested and Setext source ranges');
  const outline = formatNoteRead('N.md', source, { mode: 'outline' });
  t.ok(outline.includes('## Method — lines 7-13'), 'outline exposes an exact range for targeted reading');
  t.ok(!outline.includes('detail body') && outline.includes('body not read'), 'outline is explicitly a navigation aid, not body evidence');
  const section = formatNoteRead('N.md', source, { mode: 'section', heading: 'Method' });
  t.eq(section.split('\n\n---\n')[1], source.split('\n').slice(6,13).join('\n'), 'section returns exact Markdown including subsections and code');
  t.ok(!section.includes('result body'), 'section excludes the next peer heading');
  t.eq(formatNoteRead('N.md', source).split('\n\n---\n')[1], source, 'legacy full reads remain byte-for-byte unchanged');
  t.eq(formatNoteRead('N.md', source, {startLine:7,endLine:8}).split('\n\n---\n')[1], '## Method\nexact $x$ and [[Link]]', 'legacy ranged reads stay exact');
  t.throws(() => formatNoteRead('N.md', '# Same\none\n# Same\ntwo', {mode:'section',heading:'Same'}), 'duplicate titles fail rather than selecting the wrong section');
  t.throws(() => formatNoteRead('N.md', source, {mode:'section',heading:'Absent'}), 'missing heading does not fall back to unrelated body');
  t.throws(() => formatNoteRead('N.md', source, {mode:'section',heading:'Method',startLine:1}), 'contradictory section and range selectors fail');
  t.throws(() => formatNoteRead('N.md', source, {mode:'outline',maxLines:1}), 'outline does not silently ignore unrelated range arguments');
  t.throws(() => formatNoteRead('N.md', source, {heading:'Method'}), 'heading cannot silently select a full read');
  const many = Array.from({length:130}, (_,i) => `## H${i}\nbody ${i}`).join('\n');
  const first = formatNoteRead('N.md', many, {mode:'outline'});
  t.ok(first.includes('next_start_line=201') && !first.includes('H100'), 'large outline is bounded and carries a continuation');
  const rest = formatNoteRead('N.md', many, {mode:'outline',startLine:201});
  t.ok(rest.includes('H100') && rest.includes('H129') && !rest.includes('H99'), 'outline continuation does not repeat earlier headings');
  t.eq(noteOutline('<!--\n# hidden\n-->\n$$\n# formula\n$$\n~~~\n## code\n~~~\n    # indented\n# Visible ###').map(h=>h.title), ['Visible'], 'comments, math, indented and tilde code do not become headings');
  t.eq(noteOutline('%%\n# private comment\n%%\n<pre>\n# raw code\n</pre>\n# Visible').map(h=>h.title),['Visible'],'Obsidian comments and HTML code blocks stay out of the outline');
  const limited = formatNoteRead('N.md', '# Huge\none\ntwo\nthree\n# Next', {mode:'section',heading:'Huge'}, {maxChars:100,maxLines:2,defaultRangeLines:2});
  t.ok(limited.includes('next_start_line=3') && limited.endsWith('# Huge\none'), 'oversized section stays bounded with a resumable range');
  const crlf='# A\r\ntext\r\n## B\r\nmore\r\n# C';
  t.eq(formatNoteRead('N.md',crlf,{mode:'section',heading:'A'}).split('\n\n---\n')[1],crlf.split('\n').slice(0,4).join('\n'),'section keeps CRLF source intact');

  class TFile { constructor(path) { this.path=path; this.extension=path.split('.').pop(); } }
  const { readNote } = await load(path.resolve(__dirname, '../src/agent/tools/read_note.ts'),{TFile});
  const app={vault:{getAbstractFileByPath:p=>new TFile(p),read:async()=>source}};
  const result=await readNote.run(app,{path:'N.md',mode:'section',heading:'Method'});
  t.eq(result.status,'success','tool dispatch accepts the new section mode');
  t.ok(result.text.endsWith(source.split('\n').slice(6,13).join('\n')),'tool dispatch returns selected source');
  t.eq((await readNote.run(app,{path:'N.ts',mode:'outline'})).status,'error','code files cannot accidentally use a Markdown outline');
  t.eq((await readNote.run(app,{path:'N.md',mode:'invalid'})).errorCode,'INVALID_MODE','tool runner validates unknown modes even without dispatcher');
  app.vault.read=async()=>{throw new Error('read unavailable')};
  t.eq((await readNote.run(app,{path:'N.md'})).errorCode,'READ_FAILED','read errors become typed tool failures');
};
