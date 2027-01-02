import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import vm from 'node:vm';
import { prepareLink } from '../scripts/issue-pilot-link.mjs';
import { loadTypescript } from './helpers/load-typescript.mjs';

const email = 'alpha@example.invalid';
const origin = 'https://bright-otter-98fa94.netlify.app';
const end = '2099-01-01T12:00:00Z';
const password = 'Test-'+randomUUID();
const link = prepareLink('join',email,end);
const token = link.link.split('#join.')[1];
const key = createHash('sha256').update(token).digest('hex');
const id = randomUUID();
const normal = { email,password,confirm:password,adult:'yes',kind:'join',token };

function setup(t, fail) {
  const original = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = origin;
  t.after(()=>{if(original) process.env.NEXT_PUBLIC_SITE_URL=original;else delete process.env.NEXT_PUBLIC_SITE_URL});
  const calls = [];
  const result = () => ({data:{user:{id:fail==='mismatch'?randomUUID():id,email}},error:fail==='auth'});
  const admin = {
    async createUser(data) {calls.push(['create', data]);return result()},
    async updateUserById(subject,data) {calls.push(['update',subject,data]);return result()},
  };
  const client = {auth:{admin},async rpc(name,params) {
    calls.push([name,params]);
    if (fail==='network') throw Error('Private details');
    return name==='claim_pilot_link' ? {data:fail==='deny'?null:id,error:fail==='claim'} : {data:fail!=='finish'};
  }};
  const {GET, POST} = loadTypescript('app/pilot-access/route.ts',{
    '@/lib/supabase/admin':{createAdminClient:()=>client},
  });
  const send = (patch={},from=origin) => {
    const body = new URLSearchParams({...normal,...patch});
    return POST(new Request(origin+'/pilot-access',{body,method:'POST',headers:{origin:from,'content-length':String(Buffer.byteLength(String(body)))}}));
  };
  return {GET,send,calls};
}

test('offline issue separates link secret from SQL, rejects invalid input and fixes the site',()=>{
  assert.ok(link.link.startsWith(origin+'/pilot-access#join.'));
  assert.match(token,/^[a-zA-Z0-9_-]{43}$/);
  assert.ok(link.issue.includes(key) && link.revoke.includes(key));
  assert.ok(!link.issue.includes(token) && !link.revoke.includes(token));
  assert.notEqual(prepareLink('join',email,end).link,link.link);
  assert.throws(()=>prepareLink('reset',email,end));
  assert.throws(()=>prepareLink('join',email,'2001-01-01T00:00:00Z'));
  assert.throws(()=>prepareLink('join',"a'b@example.invalid",end));
  assert.throws(()=>prepareLink('admin',email));
});

test('opening the invitation strips its fragment, selects the correct form and never claims it',async t=>{
  const {GET,calls}=setup(t);
  for(const kind of ['join','reset','invalid']){
    const response=GET();
    const body=await response.text();
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.equal(response.headers.get('referrer-policy'),'no-referrer');
    const [,nonce,script]=body.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/);
    assert.ok(response.headers.get('content-security-policy').includes("'nonce-"+nonce+"'"));
    const form={hidden:true,elements:{adult:{},kind:{},token:{}}};
    let cleared;
    vm.runInNewContext(script,{document:{forms:[form],getElementById:()=>({})},
      location:{hash:'#'+kind+'.'+token},history:{replaceState:(_a,_b,path)=>{cleared=path}}});
    assert.equal(cleared,'/pilot-access');
    assert.equal(form.hidden,kind==='invalid');
    if(!form.hidden) {
      assert.equal(form.elements.adult.required,kind==='join');
      assert.equal(form.elements.token.value,token);
    }
  }
  assert.equal(calls.length,0);
});

test('request validation rejects before the admin client acts',async t=>{
  const {send,calls}=setup(t);
  for(const patch of [{adult:''},{password:'abc',confirm:'abc'},{confirm:'different'},{kind:'admin'},
    {token:'?bad'},{email:'no'},{password:'é'.repeat(40),confirm:'é'.repeat(40)}])
    assert.equal((await send(patch)).status,403);
  assert.equal((await send({},'https://elsewhere.invalid')).status,403);
  assert.equal(calls.length,0);
});

test('only the approved UUID gets a password and explicit adult declaration, never a client role',async t=>{
  const {send,calls}=setup(t);
  assert.equal((await send({id:randomUUID(),role:'admin'})).status,200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[
    ['claim_pilot_link',{d:key,kind:'join',address:email}],
    ['create',{id,email,password,email_confirm:true,user_metadata:{age_18_plus_confirmed:true}}],
    ['finish_pilot_link',{d:key,target:id}],
  ]);
});

test('recovery only changes the password of the bound account',async t=>{
  const {send,calls}=setup(t);
  assert.equal((await send({kind:'reset',adult:'',target:randomUUID()})).status,200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])),['update',id,{password}]);
});

test('denied, mismatched, interrupted or failed Auth changes reveal no secrets and never retry',async t=>{
  for(const fail of ['deny','claim','auth','network','finish','mismatch']){
    const {send,calls}=setup(t,fail);
    const response=await send();
    assert.equal(response.status,403);
    const text=await response.text();
    for(const value of [password,token,email,key,'Private details']) assert.ok(!text.includes(value));
    assert.equal(calls.length,fail==='finish'?3:['auth','mismatch'].includes(fail)?2:1);
  }
});
