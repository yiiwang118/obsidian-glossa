import { TFile, type App } from 'obsidian';
import { sha256Hex } from '../utils/web_content';
import { safePath } from '../context/research_project';
import { isPathInWorkspace } from './workspace_scope';
import type { ChatSession, ToolEvent } from '../types';
import { bi } from '../utils/i18n';

interface Expected { path:string; digest:string }
export interface WriteReceipt { expected?: Expected; tool:string; files:{path:string; before:string}[] }
type Stat = (path:string)=>string;

export async function reserveWrite(session:ChatSession, tool:string, paths:string[], stat:Stat, save:()=>Promise<void>, expected?:Expected) {
  const files = [...new Set(paths)].map(path=>({path,before:stat(path)}));
  const pending = session.pendingWrites ??= [];
  if (pending.some(r=>r.files.some(f=>paths.includes(f.path)))) throw new Error('Unconfirmed earlier write. Inspect files before retrying.');
  const receipt = {tool,files,expected};
  pending.push(receipt);
  const release = () => { const i = pending.indexOf(receipt); if (i>=0) pending.splice(i,1); };
  try { await save(); } catch(error) { release(); throw error; }
  return (success:boolean) => {
    if (success || files.every(f=>stat(f.path)===f.before)) release();
  };
}

/** Metadata is a change indicator, never proof that an operation succeeded. */
export function reviewWrites(receipts:WriteReceipt[], stat:Stat) {
  return receipts.flatMap(r=>r.files.map(f=>{
    const now = stat(f.path);
    const state = !now ? bi('absent','不存在') : !f.before ? bi('now present','现已存在')
      : now===f.before ? bi('metadata unchanged','文件信息未变') : bi('metadata changed','文件信息已变');
    return r.tool+' · '+f.path+' · '+state;
  })).join('\n');
}

const MAX_CHECK_BYTES = 50 * 1024 * 1024;
export async function expectedWrite(app:App, ev:ToolEvent, paths:string[], digest?:string):Promise<Expected | undefined> {
  const path = paths[0];
  if (digest) return {path,digest};
  const file = app.vault.getAbstractFileByPath(path);
  if (file instanceof TFile && file.stat.size>MAX_CHECK_BYTES) return;
  if (ev.name==='rename_note' && file instanceof TFile && ev.args.from===path && paths.length===2)
    return {path:paths[1],digest:await sha256Hex(new Uint8Array(await app.vault.readBinary(file)))};
  if (ev.name==='append_to_note' && typeof ev.args.text==='string') {
    const before = file instanceof TFile ? await app.vault.read(file) : '';
    const result = before+(file && !before.endsWith('\n') ? '\n' : '')+ev.args.text;
    return {path,digest:await sha256Hex(new TextEncoder().encode(result))};
  }
}

export async function inspectWrites(app:App, receipts:WriteReceipt[], stat:Stat, scopes:string[]) {
  const lines = [reviewWrites(receipts,stat)];
  for (const r of receipts) {
    const expected=r.expected;
    if (!expected || !safePath(expected.path) || !isPathInWorkspace(expected.path,scopes)) continue;
    const file=app.vault.getAbstractFileByPath(expected.path);
    if (!(file instanceof TFile) || file.stat.size>MAX_CHECK_BYTES) continue;
    try {
      const digest=await sha256Hex(new Uint8Array(await app.vault.readBinary(file)));
      lines.push(expected.path+' · '+(digest===expected.digest ? bi('matches intended contents','与预期内容一致') : bi('differs from intended contents','与预期内容不同')));
    } catch { lines.push(expected.path+' · '+bi('could not verify','无法核对')); }
  }
  return lines.join('\n');
}
