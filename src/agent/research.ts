import { TFile } from 'obsidian';
import type { ToolImpl } from './tools/_shared';
import { isPathInWorkspace } from './workspace_scope';
import { safePath } from '../context/research_project';
import { extractVaultPdfCached } from '../utils/media_cache';
import { pdfPageCitation } from '../utils/source_citations';
import type { PdfAnchor } from '../utils/selection_anchor';

export interface Evidence extends PdfAnchor { quote: string }
interface Note { path: string; headings: string[] }
export function rankNotes(notes: Note[], links: Record<string,Record<string,number>>, query:string, seed:string) {
  const terms = Array.from(new Set(query.toLowerCase().split(/\s+/).filter(Boolean))).slice(0,12);
  const score = (s:string) => terms.filter(q=>s.toLowerCase().includes(q)).length;
  const direct = new Map(notes.map(n=>[n.path, score(n.path)*4 + Math.max(0,...n.headings.map(score))*2 + (n.path===seed ? 6 : 0)]));
  const related = new Map<string,number>();
  for (const n of notes) {
    for (const dest of Object.keys(links[n.path] ?? {})) {
      if (!direct.has(dest)) continue;
      if (direct.get(n.path)) related.set(dest,(related.get(dest) ?? 0)+1);
      if (direct.get(dest)) related.set(n.path,(related.get(n.path) ?? 0)+1);
    }
  }
  return notes.map(n=>({path:n.path,score:direct.get(n.path)+Math.min(3,related.get(n.path) ?? 0),
    headings:[...n.headings].sort((a,b)=>score(b)-score(a)).slice(0,3).map(h=>h.slice(0,100))}))
    .filter(n=>n.score).sort((a,b)=>b.score-a.score || a.path.localeCompare(b.path)).slice(0,12);
}

export function researchTools(scopes:string[], evidence:Evidence[]): ToolImpl[] {
  const allowed = (path:string) => safePath(path) && isPathInWorkspace(path, scopes);
  const read = { dangerous:false, isReadOnly:()=>true, isDestructive:()=>false, isConcurrencySafe:()=>false };
  return [{
    ...read, describe:()=> 'Related notes',
    spec:{name:'related_notes',description:'Rank note paths and headings by keywords and inbound/outbound links. Then read relevant sections.',
      parameters:{type:'object',properties:{query:{type:'string'},path:{type:'string',description:'Optional seed note'}},required:['query']}},
    run:async (app,args)=>{
      const links = app.metadataCache.resolvedLinks;
      const candidates = new Set<string>([args.path ?? '', ...Object.keys(links), ...Object.keys(app.metadataCache.unresolvedLinks ?? {})]);
      for (const path of Object.keys(links)) {
        if (!allowed(path)) continue;
        for (const target of Object.keys(links[path])) candidates.add(target);
      }
      const notes:Note[] = [];
      for (const path of candidates) {
        if (!allowed(path) || !path.toLowerCase().endsWith('.md') || path.startsWith(app.vault.configDir+'/')) continue;
        const f = app.vault.getAbstractFileByPath(path);
        if (!(f instanceof TFile)) continue;
        notes.push({path,headings:(app.metadataCache.getFileCache(f)?.headings ?? []).slice(0,100).map(h=>h.heading)});
      }
      return JSON.stringify(rankNotes(notes, app.metadataCache.resolvedLinks, String(args.query).slice(0,200),args.path ?? ''));
    }
  },{
    ...read, describe:()=> 'Find paper evidence',
    spec:{name:'paper_evidence',description:'For paper comparisons retrieve ranked original excerpts. Cite [E1] etc beside each supported claim; label your own derivations separately.',
      parameters:{type:'object',properties:{paths:{type:'array',items:{type:'string'},maxItems:6},query:{type:'string',description:'Short phrase or keywords in source language'},pages:{type:'string'}},required:['paths','query']}},
    run:async (app,args,ctx)=>{
      const query = String(args.query ?? '').trim();
      if (!query || query.length>120 || !Array.isArray(args.paths) || !args.paths.length || args.paths.length>6) return 'Error: supply 1–6 PDFs and a short query.';
      const lines = ['Evidence from extracted text (whitespace normalized). Cite IDs beside claims and distinguish author statements from inference. Verify math visually.'];
      for (const path of new Set<string>(args.paths)) {
        if (!allowed(path)) return 'Error: outside research scope.';
        const file = app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile) || file.extension.toLowerCase()!=='pdf' || file.stat.size>50*1024*1024) { lines.push(path+' unavailable or too large'); continue; }
        const modified = file.stat.mtime;
        try {
          const {value} = await extractVaultPdfCached(app,file,{task:'search',query,pages:String(args.pages ?? ''),maxPages:80,maxChars:160000,signal:ctx?.signal});
          if (file.stat.mtime!==modified || file.path!==path) { lines.push(path+' changed'); continue; }
          lines.push(path+' · scanned '+value.pagesRead.length+'/'+value.pageCount+' pages · '+value.searchHits.length+' matching pages');
          for (const hit of [...value.searchHits].sort((a,b)=>b.count-a.count).slice(0,3)) {
            const quote = hit.snippets[0];
            if (!quote) continue;
            let idx = evidence.findIndex(e=>e.path===path && e.modified===modified && e.page===hit.page && e.quote===quote);
            if (idx<0) {
              if (evidence.length>=36) {lines.push('Evidence limit reached.'); break;}
              idx=evidence.push({path,modified,page:hit.page,quote})-1;
            }
            lines.push('[E'+(idx+1)+'] '+pdfPageCitation(path,hit.page)+' '+quote);
          }
        } catch(error) { if(ctx?.signal?.aborted) throw error; lines.push(path+' extraction failed'); }
      }
      return lines.join('\n');
    }
  }];
}
