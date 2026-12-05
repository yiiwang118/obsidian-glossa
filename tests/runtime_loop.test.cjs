const path = require('path');
exports.run = async (t, load) => {
  const { runAgentLoop } = await load(path.resolve(__dirname, '../src/agent/loop.ts'));
  const requests = [], events = [];
  let n = 0, boundary = 0;
  const provider = { id:'test', displayName:'Test', defaultModel:()=>'', isAvailable:async()=>true, async *stream(req) {
    requests.push(JSON.parse(JSON.stringify(req)));
    if (n++ === 0) yield {type:'tool_call', id:'call', name:'structured', args:{}};
    else yield {type:'text',text:'Done'};
    yield {type:'final',text:''};
  }};
  const options = { app:{vault:{adapter:{exists:async()=>false},getName:()=> 'Test',getAbstractFileByPath:()=>null},workspace:{},metadataCache:{}}, provider, systemPrompt:'test', userContent:'begin',history:[],enableTools:true,permissionLevel:'read-only',runMode:'plan',maxSteps:3,autoApproveTools:[],neverApproveTools:[],onText:()=>{},onToolStart:()=>{},onToolEnd:ev=>events.push({...ev}),onStepBoundary:()=>{},onFinal:()=>{},onError:error=>{throw Error(error);},takeSteering:async()=>boundary++ ? ['New correction'] : [], runtimeTools:[{ spec:{name:'structured',description:'read-only test',parameters:{type:'object'}},dangerous:false,isReadOnly:()=>true,isConcurrencySafe:()=>true,describe:()=>'',run:async()=>({ status:'success', text:'Error: this is literal note content', modelText:'Compact model projection', data:{ok:true} }) }] };
  await runAgentLoop(options);
  t.eq(events.at(-1).status, 'success', 'explicit success beats error-looking note content');
  const result = requests[1].messages.find(m=>m.toolCallId==='call');
  t.eq(result.content, 'Compact model projection', 'model projection separated from UI');
  t.eq(result.toolIsError, false, 'structured success preserved in wire protocol');
  t.ok(events.at(-1).result.startsWith('Error:'), 'UI keeps full projection');
  t.ok(requests[1].messages.some(m=>m.content==='New correction'), 'steering enters next model step');
  const {RunBudget}=await load(path.resolve(__dirname,'../src/agent/run_limits.ts'));
  const budget=new RunBudget(2), paused=[], notes=[], progress=[];
  let turn=0;
  const planProvider={async *stream(){
    if (turn++===0) yield {type:'tool_call',id:'plan',name:'todo_write',args:{items:[{content:'Verify links',activeForm:'Verifying links',status:'in_progress'}]}};
    else yield {type:'text',text:'Partial analysis'};
    yield {type:'final',text:''};
  }};
  const planRun={...options,provider:planProvider,takeSteering:async()=>[],budget,onError:e=>paused.push(e),onText:d=>notes.push(d),onToolEnd:e=>progress.push(e.status)};
  await runAgentLoop(planRun);
  t.ok(notes.join('').includes('Verify links') && progress.includes('success'),'final answers report unresolved plan steps');
  await runAgentLoop({...planRun,forkDepth:1});
  t.eq(turn,2,'a child sharing an exhausted parent budget cannot issue another request');
  t.ok(budget.exhausted && paused.length===1 && notes.includes('Partial analysis'),'budget pause preserves earlier results');
  const wire = [];
  let steps = 0;
  await runAgentLoop({...options, history:[{role:'user', content:'old file A'}],
    takeSteering:async()=> ++steps === 2 ? ['File B: explain only, do not edit'] : [],
    onContextOverflow:async()=>[{role:'user',content:'summary of A'}],
    provider:{async *stream(req) {
      wire.push(JSON.parse(JSON.stringify(req.messages)));
      if (wire.length === 1) yield {type:'tool_call',id:'proof',name:'structured',args:{}};
      if (wire.length === 2) { yield {type:'context_overflow',message:'too long'}; return; }
      yield {type:'final',text:''};
    }}
  });
  t.eq(wire[2].map(m=>m.role), ['user','user','assistant','tool','user'], 'overflow preserves the live tool pair and steering order');
  t.eq(wire[2].slice(1), wire[1].slice(1), 'current input and tool outputs survive verbatim');
  t.eq(wire[2][0].content, 'summary of A', 'only earlier history is replaced');

  const oldRun = new AbortController(), visible = [];
  let release, started;
  const blocked = new Promise(r=>{release=r}), ready = new Promise(r=>{started=r});
  const streamRun = (stream,signal)=>runAgentLoop({...options,signal,provider:{stream},takeSteering:async()=>[],onText:x=>visible.push(x)});
  const stale = streamRun(async function*(){ started(); await blocked; yield {type:'text', text:'duplicate paragraph'}; },oldRun.signal);
  await ready; oldRun.abort();
  await streamRun(async function*(){yield {type:'text', text:'new paragraph'};yield {type:'final',text:''};});
  release(); await stale;
  t.eq(visible,['new paragraph'],'late output after stop cannot append to the retried answer');
  const abort = new AbortController(); abort.abort(); n=0; requests.length=0;
  await runAgentLoop({...options,signal:abort.signal});
  t.eq(requests.length,0,'already cancelled run never calls provider');
  const { pruneUnderPressure } = await load(path.resolve(__dirname, '../src/utils/context_pressure.ts'));
  const pair=(id,name,isError=false)=>[{role:'assistant',content:'',toolCalls:[{id,name,args:{}}]}, {role:'tool',toolCallId:id,toolName:name,toolIsError:isError,content:'Evidence '.repeat(2000)}];
  const messages=[...pair('old','read_note'),...pair('write','write_note'),...pair('error','read_note',true),...pair('unknown','external_mutation'),...pair('recent','read_note')];
  const pressure=pruneUnderPressure(messages,100);
  t.eq(pressure.ids,['old'],'only old successful reads automatically pruned');
  t.ok(!pressure.messages.some(m=>m.toolCallId==='old'||m.toolCalls?.some(c=>c.id==='old')),'call and result removed together');
  t.ok(pressure.messages.some(m=>m.toolCallId==='write'),'write evidence retained');
  t.eq(messages.length,10,'visible original history untouched');
  const cliEvents = [], cliErrors = [];
  const cli = { async *stream() {
    yield { type: 'tool_event', id: 'native-tool', name: 'bash', args: {}, status: 'success', result: 'finished output' };
    yield { type: 'tool_event', id: 'native-tool', name: 'bash', args: {}, status: 'running' };
    yield { type: 'final', text: '' };
  } };
  await runAgentLoop({ ...options, provider: cli, enableTools: false, onToolEnd: ev => cliEvents.push(ev), onError: error => cliErrors.push(error) });
  t.eq(cliEvents.length, 1, 'native completion-only events finalize once');
  t.eq(cliEvents[0].result, 'finished output', 'native completion-only event retains result');
  t.eq(cliEvents[0].status, 'success', 'late running event cannot reopen a tool');
  let finalUsage, cacheUsage;
  const summed = { async *stream() { yield { type: 'text', text: 'Done' }; yield { type: 'final', text: '', usage: { input: 1300, output: 130, lastInput: 700 } }; } };
  await runAgentLoop({ ...options, provider: summed, onFinal: usage => { finalUsage = usage; }, onCacheContext: (_request, _answer, _at, usage) => { cacheUsage = usage; } });
  t.eq([finalUsage.input, finalUsage.lastInput], [1300, 700], 'a provider that sums calls keeps its latest prompt size for the gauge');
  t.eq(cacheUsage.input, 1300, 'the final request usage reaches the idle-compaction hook');
  const disconnected = { async *stream() { yield { type: 'text', text: 'Partial output' }; } };
  await runAgentLoop({ ...options, provider: disconnected, onError: error => cliErrors.push(error) });
  t.ok(cliErrors.some(e => e.includes('disconnected')), 'missing final frame reports failure instead of completion');

};
