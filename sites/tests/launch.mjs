import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { verifyBackup } from '../scripts/verify-backup.mjs';
import { zipSync } from 'fflate';

const base=process.env.HOLYHUB_TEST_BASE,state=process.env.HOLYHUB_TEST_STATE;
assert.equal(new URL(base).hostname,'127.0.0.1');assert(state);
const cookie='__sites_local_auth=1',other='__sites_local_auth=member';
const get=(route,auth=cookie,extra={})=>fetch(base+route,{headers:{connection:'close',...(auth?{cookie:auth}:{}),...extra},redirect:'manual'});
const post=async(action,fields={},auth=cookie)=>{const body=new FormData();body.set('action',action);for(const[k,v]of Object.entries(fields))body.set(k,v);return fetch(base+'/api/actions',{method:'POST',headers:{connection:'close',Origin:base,Accept:'application/json',...(auth?{cookie:auth}:{})},body})};
const cli=path.resolve('node_modules/wrangler/bin/wrangler.js');
const execute=promisify(execFile);
// Keep the event loop free to process HTTP connection close events while Wrangler runs.
const sql=async command=>{const r=await execute(process.execPath,[cli,'d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to',state,'--command',command,'--json'],{encoding:'utf8',env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false'}});return JSON.parse(r.stdout.slice(r.stdout.indexOf('[')))[0].results;};
let count=0;const check=(ok,message)=>{assert(ok,message);console.log('PASS',message);count++;};
for(const route of ['/cookies','/contact'])check((await get(route,null)).ok,route+' is public');
check((await get('/api/admin/backup',null)).status===403,'anonymous backup denied');
check((await get('/api/account/export',null)).status===403,'anonymous account export denied');
check([302,307].includes((await get('/account',null,{'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'})).status),'local proxy strips spoofed identity headers');
check((await get('/account',other)).ok,'independent non-admin fixture signs in');
check((await get('/api/admin/backup',other)).status===403,'non-admin cannot export everyone');
check((await get('/seller/products/local-other-product')).status===404,'another owner cannot open private product editor');
check((await post('product.save',{id:'local-other-product',version:'1',name:'Forged ownership',description:'This should never overwrite another owners information.',category:'Other',price:'1',stock:'1',delivery_info:'A local ownership test only.'})).status===400,'another owner cannot edit private product');
check((await post('product.moderate',{id:'local-other-product',version:'1',moderation_status:'visible'},other)).status===403,'non-admin moderation denied');
const mine=await (await get('/api/account/export')).json();
check(mine.profile.id==='local_seedy'&&!JSON.stringify(mine).includes('other@sites.test'),'personal export contains only own records');
const foreign=await (await get('/api/account/export',other)).json();
check(foreign.profile.id==='local-other-owner'&&!JSON.stringify(foreign).includes('seedy@sites.test'),'second user export does not expose administrator data');
const business=mine.business;
const valid={id:business.id,version:String(business.version),name:business.name,category:business.category,location:business.location,summary:business.summary,description:business.description,faith:'yes'};
check((await post('business.save',{...valid,website:''})).status===400,'contact website required');
check((await post('business.save',{...valid,website:'http://example.com'})).status===400,'insecure contact URL rejected');
const unsupported=await fetch(base+'/api/actions',{method:'POST',headers:{cookie,Origin:base,'Content-Type':'application/json'},body:'{}'});
check(unsupported.status===415,'unsupported form content type rejected');
const large=await post('profile.save',{name:'x'.repeat(5_100_000)});
check(large.status===413,'oversized streamed form rejected');
const before=(await sql(`SELECT version,status FROM hh_businesses WHERE id='${business.id}'`))[0];
await sql("CREATE TRIGGER local_fail_notification BEFORE INSERT ON hh_notifications WHEN NEW.message LIKE '%rollback-test%' BEGIN SELECT RAISE(ABORT,'local notification failure'); END");
try {
  const result=await post('business.review',{id:business.id,version:String(before.version),status:'rejected',review_note:'rollback-test'});
  check(result.status===503,'provider error has safe retry response');
  const after=(await sql(`SELECT version,status FROM hh_businesses WHERE id='${business.id}'`))[0];
  check(JSON.stringify(before)===JSON.stringify(after),'failed notification rolls back review decision and version');
} finally {await sql('DROP TRIGGER local_fail_notification');}
const product=mine.products[0];
const productBefore=(await sql(`SELECT version,moderation_status FROM hh_products WHERE id='${product.id}'`))[0];
await sql("CREATE TRIGGER local_fail_audit BEFORE INSERT ON hh_audit WHEN NEW.action='product.moderate' BEGIN SELECT RAISE(ABORT,'local audit failure'); END");
try {
  check((await post('product.moderate',{id:product.id,version:String(productBefore.version),moderation_status:'visible'})).status===503,'failed activity record returns safe provider error');
  const productAfter=(await sql(`SELECT version,moderation_status FROM hh_products WHERE id='${product.id}'`))[0];
  check(JSON.stringify(productBefore)===JSON.stringify(productAfter),'failed activity record rolls back moderation and version');
} finally {await sql('DROP TRIGGER local_fail_audit');}
check((await post('member.suspend',{id:'local_seedy',suspended:'1'})).status===400,'administrator cannot suspend their own access');
check((await post('member.suspend',{id:'local-other-owner',suspended:'1'})).ok,'administrator suspends a regular member');
try {check((await get('/api/account/export',other)).status===403,'suspended user export denied');check((await post('profile.save',{name:'Blocked'},other)).status===403,'suspended user write denied');}
finally{check((await post('member.suspend',{id:'local-other-owner',suspended:'0'})).ok,'administrator restores a regular member');}
const backup=await get('/api/admin/backup');check(backup.ok&&backup.headers.get('cache-control').includes('no-store'),'administrator backup is private and downloadable');
const filename=path.resolve('work/verified-local-backup.zip');await writeFile(filename,Buffer.from(await backup.arrayBuffer()));
const verified=await verifyBackup(filename);check(verified.database.hh_photos.length>0,'complete backup includes recorded photos');
const broken={...verified.files,'database.json':new TextEncoder().encode('{}')};const corrupt=path.resolve('work/corrupt-local-backup.zip');await writeFile(corrupt,zipSync(broken));
let refused=false;try{await verifyBackup(corrupt);}catch{refused=true;}check(refused,'changed backup checksum rejected');
const restore=spawnSync(process.execPath,['scripts/restore-local.mjs',filename],{encoding:'utf8',env:process.env,maxBuffer:8_000_000});
if(restore.status!==0)console.error(restore.stderr,restore.stdout);
check(restore.status===0,'complete database and photo restore passes in a new isolated local store');
console.log(restore.stdout.trim().split('\n').pop());
await writeFile('work/integration-results.json',JSON.stringify({passed:count,restored:restore.status===0,backup:filename,checkedAt:new Date().toISOString()},null,2));
console.log(`${count} additional launch checks passed.`);
