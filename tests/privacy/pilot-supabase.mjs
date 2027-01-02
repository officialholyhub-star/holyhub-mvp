// Only paired with pilot-supabase.sh. Real Auth, PostgREST and Storage on loopback.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadTypescript } from '../helpers/load-typescript.mjs';
import { prepareLink } from '../../scripts/issue-pilot-link.mjs';

function check(ok,label) {
  if (!ok) throw Error('FAILED '+label);
  console.log('PASS '+label);
}
function data(response,step){
  if(response.error && /^(permission denied for (schema|table|function)|new row violates row-level security policy for table) "?[a-z_]+"?$/.test(response.error.message)) console.error(response.error.message);
  if(response.error) throw Error('FAILED '+step+' '+String(response.error.code??response.error.status??'unknown').replace(/[^a-zA-Z0-9_-]/g,''));
  return response.data;
}
check(process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted' &&
  process.env.HH_TEST_SERVICE && process.env.HH_TEST_ANON,'ephemeral runner');
function db(input) {
  return execFileSync('docker',['exec','-i','supabase_db_hh-invite-test','psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
    {encoding:'utf8',input,stdio:['pipe','pipe','pipe']}).trim();
}
const local = 'http://127.0.0.1:54321';
const client = (key=process.env.HH_TEST_ANON)=>createClient(local,key,{auth:{persistSession:false,autoRefreshToken:false}});
const origin = 'https://fixture.invalid';
process.env.NEXT_PUBLIC_SITE_URL = origin;
const service = client(process.env.HH_TEST_SERVICE);
const {POST} = loadTypescript('app/pilot-access/route.ts',{'@/lib/supabase/admin':{createAdminClient:()=>service}});
const secret = () => 'HH!8a'+randomUUID();
const accounts = ['one','two'].map(name=>({name,email:name+'@example.com',password:secret()}));
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
function issue(kind,email) {
  const {issue,link} = prepareLink(kind,email,kind==='join'?'2099-01-01T00:00:00Z':'');
  db(issue);
  return link.split('#')[1].split('.')[1];
}
async function redeem(kind,token,{email,password}) {
  const body=new URLSearchParams({kind,token,email,password,confirm:password,adult:'yes'});
  return (await POST(new Request(origin+'/pilot-access',{method:'POST',body,headers:{origin,'content-length':String(Buffer.byteLength(String(body)))}}))).status;
}
async function login({email,password}){
  const c=client();
  const {user}=data(await c.auth.signInWithPassword({email,password}),'login');
  check(data(await c.rpc('pilot_invited'),'check invitation')===true,'authenticated invitation');
  return {c,id:user.id};
}
async function verify(){
  const uninvited = await client().auth.signUp({email:'guest@example.com',password:secret(),options:{data:{age_18_plus_confirmed:true}}});
  check(uninvited.error?.code==='signup_disabled','provider refuses public signup');
  check((await client().from('profiles').select('id')).error,'guest denied by API hook');
  db('update private.pilot_gate set enabled=true;');
  for(const a of accounts) {
    const token=issue('join',a.email);
    const results=await Promise.all([redeem('join',token,a),redeem('join',token,a)]);
    if (!results.includes(200)) {
      console.log('Claimed / completed / Auth rows',db('select count(claimed_at),count(completed_at),(select count(*) from auth.users) from private.pilot_links;'));
    }
    check(results.sort().join(',')==='200,403','concurrent redemption creates exactly one identity');
    Object.assign(a,await login(a));
    check(/^[a-f0-9-]{36}$/.test(a.id),'provider returned UUID');
    db("insert into public.user_roles(user_id,role) values ('"+a.id+"','lister');");
    a.files=[];
    for(const bucket of ['product-images-private','lister-logos-private']) {
      const path=a.id+'/tmp-'+randomUUID()+'.png';
      data(await a.c.storage.from(bucket).upload(path,image,{contentType:'image/png'}),'upload '+bucket);
      a.files.push({bucket,path,ref:'/api/private-images/'+bucket+'/'+path});
    }
    const params={p_revision:0,p_updated_at:null,p_fields:{business_name:a.name},p_final:false,p_onboarding:true};
    check(data(await a.c.rpc('save_shop',params),'save shop draft')===1,'first shop draft');
    data(await a.c.from('product_working_drafts').insert({user_id:a.id,fields:{name:a.name},images:[a.files[0].ref]}),'product draft');
    const {c:second}=await login(a);
    check(data(await second.from('lister_progress').select('shop_draft').single(),'resume shop').shop_draft.business_name===a.name,'separate session resumes shop');
    const draft=data(await second.from('product_working_drafts').select('fields,images').single(),'resume draft');
    check(draft.fields.name===a.name && draft.images[0]===a.files[0].ref,'separate session resumes product and private photo reference');
    const fields={business_name:a.name,description:'Fixture',category_type:'Books',dispatch_window:'1-2-working-days',delivery_charge:'0',logo_url:a.files[1].ref};
    data(await second.rpc('save_shop',{...params,p_revision:1,p_final:true,p_fields:fields}),'finish shop with logo');
    check((await a.c.rpc('save_shop',params)).error,'stale revision cannot overwrite shop');
  }
  for (const a of accounts) {
    const other=accounts.find(b=>a!==b);
    for(const {bucket,path} of a.files) {
      const blob=data(await a.c.storage.from(bucket).download(path),'owner download '+bucket);
      check(image.equals(Buffer.from(await blob.arrayBuffer())),'owner bytes match '+bucket);
      check((await other.c.storage.from(bucket).download(path)).error,'other seller denied '+bucket);
      check((await client().storage.from(bucket).download(path)).error,'anonymous denied '+bucket);
    }
    for(const table of ['product_working_drafts','lister_progress','lister_storefronts']){
      check(!data(await other.c.from(table).select('user_id').eq('user_id',a.id),'isolation '+table).length,'other seller denied '+table);
    }
  }
  check(db('select (select count(*) from public.listing_usage),(select count(*) from public.orders),(select count(*) from public.products where is_published)')==='0|0|0','no slot use, orders or published products');
  const [one,two]=accounts;
  const reset=issue('reset',one.email);
  const updated={email:one.email,password:secret()};
  check(await redeem('reset',reset,updated)===200 && await redeem('reset',reset,updated)===403,'single use password recovery');
  check((await client().auth.signInWithPassword({email:one.email,password:one.password})).error,'old password refused');
  check((await one.c.from('lister_progress').select('user_id')).error,'old session refused');
  const {c}=await login(updated);
  check(data(await c.from('product_working_drafts').select('fields').single(),'recovered draft').fields.name===one.name,'same draft after recovery');
  db("update private.pilot_invitations set revoked_at=now() where user_id='"+two.id+"';");
  check((await two.c.from('lister_progress').select('user_id')).error,'revoked seller loses API access');
  for(const {bucket,path} of two.files) check((await two.c.storage.from(bucket).download(path)).error,'revoked seller loses '+bucket);
}
verify().catch(error=>{
  console.error(error.message.startsWith('FAILED ')?error.message:'Disposable provider operation failed');
  process.exitCode=1;
});
