const path = require('path');

exports.run = async (t, load) => {
  const {textCliModels, TextCliDecoder, OPENCODE_CHAT_CONFIG} = await load(path.resolve(__dirname, '../src/providers/text_cli.ts'));
  const {cliArguments} = await load(path.resolve(__dirname,'../src/providers/cli_protocol.ts'));
  const {localCliCandidates} = await load(path.resolve(__dirname,'../src/providers/cli_discovery.ts'));
  t.ok(localCliCandidates('opencode-cli','/home/me','linux').includes('/home/me/.opencode/bin/opencode'), 'OpenCode standalone install is found outside PATH');
  t.ok(localCliCandidates('pi-cli','/home/me','linux').includes('/home/me/.pi/agent/bin/pi'), 'Pi installer location is checked');
  const table = 'provider  model  context  max-out  thinking  images\ntest  test-model  200k  16k  yes  no';
  t.eq(textCliModels('pi-cli',table).map(m=>m.id),['test/test-model'],'Pi model table yields qualified IDs without guessed effort levels');
  t.eq(textCliModels('pi-cli','No models available. Use /login.').length,0,'Pi setup message is not parsed as a model');
  t.eq(textCliModels('opencode-cli','gateway/org/model\nnot a model\ngateway/org/model').map(m=>m.id),['gateway/org/model'],'OpenCode catalog preserves nested model names and deduplicates');
  const pi = cliArguments({kind:'pi-cli',model:'test/test-model'},{},'/vault');
  t.ok(['--no-session','--no-tools','--no-extensions','--no-mcp','--no-approve'].every(flag=>pi.includes(flag)), 'Pi chat uses explicit context without model tools');
  const oc = cliArguments({kind:'opencode-cli',model:'test/model',customReasoningEffort:'high'},{},'/vault');
  t.ok(oc.includes('test/model#high') && oc.includes('--standalone') && oc.includes('--archived'), 'OpenCode uses standalone text chat and qualified variant');
  t.ok(OPENCODE_CHAT_CONFIG.policies.some(p=>p.action==='tool.use' && p.effect==='deny' && p.resource==='*'), 'OpenCode chat denies tool actions');
  const decoder = new TextCliDecoder('pi-cli');
  decoder.decode({type:'message_end',message:{role:'assistant',stopReason:'error'}});
  t.eq(decoder.decode({type:'agent_end',willRetry:true}),[],'Pi retry does not publish a failed turn');
  decoder.decode({type:'message_end',message:{role:'assistant',stopReason:'stop',content:[{type:'text',text:'hello'}]}});
  t.eq(decoder.decode({type:'agent_end'}).map(c=>c.text),['hello','hello'],'Pi delivers assistant text and final');
  const open = new TextCliDecoder('opencode-cli');
  open.decode({type:'text',part:{text:'hi'}});
  t.eq(open.decode({type:'step_finish',part:{reason:'stop'}}),[{type:'final',text:'hi'}],'OpenCode final retains returned text');
};
