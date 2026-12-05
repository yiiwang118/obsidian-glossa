const path=require('path');
const fs=require('fs');
const os=require('os');
exports.run=async(t,load)=>{
  const {localCliCandidates}=await load(path.resolve(__dirname,'../src/providers/cli_discovery.ts'));
  const paths=localCliCandidates('codex-cli','/Users/test','darwin');
  t.eq(paths[0],'codex','normal command lookup retains precedence');
  t.ok(paths.includes('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),'discovers the ChatGPT bundled CLI');
  t.ok(paths.includes('/Users/test/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),'checks user app installations too');
  t.eq(localCliCandidates('codex-cli','/Users/test','darwin',' /custom/missing '),['/custom/missing'],'explicit override never falls back to another installation');
  t.ok(!localCliCandidates('codex-cli','/home/test','linux').some(p=>p.includes('.app/')),'macOS bundle probes stay off other platforms');
  t.ok(!localCliCandidates('claude-code-cli','/Users/test','darwin').some(p=>p.includes('codex')),'provider discovery cannot switch to a different CLI');
  t.eq(localCliCandidates('custom-api','/Users/test','darwin'),[],'API endpoints never launch local tools');
  t.ok(paths.every(p=>!p.includes('/Contents/MacOS/')),'GUI executables are never CLI candidates');
  const {findLocalCli}=await load(path.resolve(__dirname,'../src/providers/local_cli.ts'),{Platform:{isDesktopApp:true,isWin:process.platform==='win32'}});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'glossa-discovery-'));
  try {
    t.eq(await findLocalCli('codex-cli',path.join(dir,'missing')),null,'a missing manual executable fails without running an installed fallback');
    const ctl=new AbortController();ctl.abort();
    let cancelled=false;
    try{await findLocalCli('codex-cli',path.join(dir,'missing'),ctl.signal)}catch(e){cancelled=/cancelled/.test(e.message)}
    t.ok(cancelled,'already-cancelled discovery never probes');
    if(process.platform==='win32')return;
    const marker=path.join(dir,'pid');
    const executable=path.join(dir,'stuck');
    fs.writeFileSync(executable,`#!/usr/bin/env node\nrequire('fs').writeFileSync(${JSON.stringify(marker)},String(process.pid));process.on('SIGTERM',()=>{});setInterval(()=>{},1000);`,{mode:0o755});
    const controller=new AbortController();
    const started=Date.now();
    const pending=findLocalCli('codex-cli',executable,controller.signal).then(()=>false,e=>/cancelled/.test(e.message));
    for(let i=0;i<100&&!fs.existsSync(marker);i++)await new Promise(r=>setTimeout(r,20));
    controller.abort();
    t.ok(await pending,'cancelling a hung version probe is reported as cancellation');
    t.ok(Date.now()-started<3000,'cancellation does not wait for the probe timeout');
    const pid=Number(fs.readFileSync(marker,'utf8'));
    let alive=true;
    for(let i=0;i<50&&alive;i++){try{process.kill(pid,0);await new Promise(r=>setTimeout(r,20))}catch{alive=false}}
    t.ok(!alive,'probe ignoring SIGTERM is still terminated');
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
};
