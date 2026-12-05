const path=require('path');
exports.run=async(t,load)=>{
  const moduleOf=(name,obs)=>load(path.resolve(__dirname,'../src/'+name+'.ts'),obs);
  const project=await moduleOf('context/research_project');
  const finding=(text,replaces)=>({text,source:'paper p. 9',confirmed:123,replaces});
  const p={enabled:true,root:'Lab/RL',conventions:'Notation',findings:[finding('old'),finding('updated',0),finding('withdraw'),finding('',2)]};
  t.eq(project.projectScope(p,['Lab']),['Lab/RL'],'project narrows permissions');
  t.throws(()=>project.projectScope(p,['Lab/R']), 'similar prefix cannot grant access');
  t.throws(()=>project.projectScope({...p,root:'Lab/../private'},[]),'traversal rejected');
  t.eq(project.activeFindings(p).map(f=>f.text),['updated'],'replacement and withdrawal hide old findings');
  t.ok(!project.projectPrompt(p).includes('old') && project.projectPrompt(p).includes('paper p. 9'),'only current sourced conclusions sent');
  t.ok(!project.validProject({...p,findings:[finding('circular',0)]}),'invalid history rejected');
  const folders=await moduleOf('utils/chat_folders');
  t.eq(folders.normalizeFolders([{id:'a',name:'A',project:p}])[0].project,p,'index reload retains revision history');
  class TFile { constructor(path){this.path=path;this.extension=path.split('.').pop();this.stat={mtime:1,size:10}} }
  const pdf={getDocument:()=>({promise:Promise.resolve({numPages:2,getPage:async n=>({getTextContent:async()=>({items:[{str:n===2?'MLA uses compression':'Not relevant'}]})}),destroy(){}})})};
  const {researchTools}=await moduleOf('agent/research',{TFile,loadPdfJs:async()=>pdf});
  const evidence=[], reads=[];
  const [map,papers]=researchTools(['Lab'],evidence);
  const files=['Lab/A.md','Lab/B.md','Lab/C.md','Private/D.md'].map(s=>new TFile(s));
  const app={vault:{getAbstractFileByPath:p=>files.find(f=>f.path===p) ?? new TFile(p),readBinary:async f=>{reads.push(f.path);return new ArrayBuffer(10)}},
    metadataCache:{resolvedLinks:{'Lab/A.md':{'Lab/B.md':1,'Private/D.md':1},'Lab/C.md':{'Lab/A.md':1}},
      getFileCache:f=>({headings:[{heading:f===files[0]?'compression':'other'}]})}};
  const ranked=JSON.parse(await map.run(app,{query:'compression'}));
  t.eq(ranked.map(n=>n.path),files.slice(0,3).map(f=>f.path),'title match finds inbound and outbound neighbors only in scope');
  await papers.run(app,{query:'MLA',paths:['Private/P.pdf']});
  t.eq(reads,[],'out of scope PDFs never read');
  const results=await papers.run(app,{query:'MLA',paths:['Lab/P.pdf','Lab/Q.pdf']});
  t.ok(results.includes('[E2]') && results.includes('#page=2'),'multi-paper search cites actual pages');
  t.eq(evidence.map(e=>e.quote),['MLA uses compression','MLA uses compression'],'evidence comes from the text layer');
  const {reserveWrite,expectedWrite,inspectWrites}=await moduleOf('agent/write_receipts',{TFile});
  app.vault.read=async()=> 'before';
  app.vault.readBinary=async()=>new TextEncoder().encode('before\nafter').buffer;
  const expected=await expectedWrite(app,{name:'append_to_note',args:{text:'after'}},['Lab/A.md']);
  const s={}; let disk,version='v1';
  const finish=await reserveWrite(s,'append_to_note',['Lab/A.md'],()=>version,async()=>{disk=JSON.stringify(s)},expected);
  version='v2'; finish(true);
  t.eq(s.pendingWrites,[],'successful write clears receipt');
  const restored=JSON.parse(disk);
  t.ok((await inspectWrites(app,restored.pendingWrites,()=>version,['Lab'])).includes('matches intended'),'crash after append detects matching bytes');
  let blocked=false;
  try{await reserveWrite(restored,'append_to_note',['Lab/A.md'],()=>version,async()=>{})}catch{blocked=true}
  t.ok(blocked,'unknown write cannot repeat silently');
  try{await reserveWrite(s,'write_note',['x'],()=>'',async()=>{throw Error('disk full')})}catch{}
  t.eq(s.pendingWrites,[],'failed intent save never authorizes a pending edit');
  const {SearchProgress}=await moduleOf('agent/run_limits');
  const searches=new SearchProgress();
  for(let i=0;i<3;i++){searches.observe('web_search','query '+i+' https://example.org/p');searches.observe('read_note','same');}
  t.ok(searches.blocked.has('web_search')&&!searches.blocked.has('read_note'),'same sources despite new queries, but verification reads stay allowed');
  searches.reset();t.eq(searches.blocked.size,0,'new user steering resets search guard');
  const {mergeExamples}=await moduleOf('agent/learning_model');
  const test={name:'fix',request:'rewrite',shouldTrigger:true,includes:['a'],excludes:['b']};
  const merged=mergeExamples([test],[test,{...test,shouldTrigger:false,request:'explain'}]);
  t.eq(merged.map(x=>[x.name,x.shouldTrigger]),[['fix',true],['fix #2',false]],'regeneration keeps old regression and distinct nearby negative');
};
