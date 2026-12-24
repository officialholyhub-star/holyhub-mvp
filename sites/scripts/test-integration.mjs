import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, unlink, open } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import net from 'node:net';

await mkdir('work',{recursive:true});
// SQLite inside workerd on Windows still encounters native path-length limits.
const directory=await mkdtemp(path.resolve('work/i-'));
const state=directory;
const port=await new Promise(resolve=>{const server=net.createServer();server.listen(0,'127.0.0.1',()=>{const value=server.address().port;server.close(()=>resolve(value))})});
const base=`http://127.0.0.1:${port}`;
const env={...process.env,HOLYHUB_TEST_BASE:base,HOLYHUB_TEST_STATE:state,WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false'};
const run=args=>{const child=spawnSync(process.execPath,args,{env,stdio:'inherit'});if(child.status!==0)throw new Error('Integration command failed.');};
let server,createdVariables=false;
try {
  // Never overwrite a developer's private runtime configuration.
  await writeFile('.dev.vars','HOLYHUB_ADMIN_EMAILS=seedy@sites.test\n',{flag:'wx'});createdVariables=true;
  run(['node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to',state,'--file','drizzle/0000_milky_madame_hydra.sql']);
  run(['node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to',state,'--file','tests/ownership-fixture.sql']);
  const log=await open(path.join(directory,'server.log'),'w');
  server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{env,stdio:['ignore',log.fd,log.fd]});
  let ready=false;
  for(let i=0;i<90;i++){
    if(server.exitCode!==null)throw new Error(`Preview stopped. Inspect ${directory}/server.log`);
    try{const r=await fetch(base+'/api/health',{signal:AbortSignal.timeout(2000)});if(r.ok){ready=true;break;}}catch{}
    await wait(500);
  }
  if(!ready)throw new Error(`Preview not ready. Inspect ${directory}/server.log`);
  console.log(`Local fixture server: ${base}`);
  run(['tests/smoke.mjs']);
  run(['tests/launch.mjs']);
} finally {
  if(server?.pid){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore'});else server.kill('SIGTERM');}
  if(createdVariables)await unlink('.dev.vars');
}
