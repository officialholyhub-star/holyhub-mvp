import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server.js';
import { loadTypescript } from './helpers/load-typescript.mjs';
import { load, render } from './helpers/render-progress.mjs';

const access = loadTypescript('lib/pilot-access.ts');
function session(allow, id = 'fixture') {
  return {
    auth: { getUser: async () => ({data:{user: id ? {id} : null}}) },
    rpc: async name => {
      assert.equal(name, 'pilot_invited');
      return {data:allow};
    },
  };
}
async function visit(path, client, method = 'GET') {
  const { proxy } = loadTypescript('proxy.ts', {
    '@/lib/pilot-access': {...access, stagingConfig() {}},
    '@supabase/ssr': {createServerClient: () => client},
  });
  return proxy(new NextRequest(new URL(path,'https://example.com'), {
    method, headers:{'x-holyhub-request-path':'//evil.test'},
  }));
}

test('no public storefront or extension-based bypass, including RSC and authenticated nonmembers', async () => {
  for (const path of ['/', '/lister/storefront/id/', '/account', '/admin', '/products/id.rsc', '/secret.png']) {
    const denied = await visit(path, session(false));
    assert.equal(denied.status,307);
    assert.equal(new URL(denied.headers.get('location')).pathname,'/pilot-login');
    assert.match(denied.headers.get('cache-control'),/no-store/);
    assert.equal((await visit(path,session(true))).status,200);
  }
  assert.equal((await visit('/',session(true,null))).status,307);
  assert.equal((await visit('/account',session(false),'POST')).status,403);
  const res = await visit('/admin/products?status=pending',session(true));
  assert.equal(res.headers.get('x-middleware-request-x-holyhub-request-path'),'/admin/products?status=pending');
});

test('API, image and standalone login boundaries',async () => {
  for (const path of ['/api/favourites','/api/private-images/x/y/file.jpg']) {
    assert.equal((await visit(path,session(false))).status,403);
  }
  for (const path of ['/auth/signup','/auth/callback','/auth/forgot-password','/checkout','/api/stripe/webhook','/_next/image']) {
    assert.equal((await visit(path,session(true))).status,404);
  }
  assert.equal((await visit('/pilot-login',session(false))).status,200);
});

test('pilot sign-in offers both canonical notices without a session or additional private routes', async () => {
  const privacy = load('app/privacy/page.tsx');
  const cookies = load('app/cookies/page.tsx');
  const { GET } = loadTypescript('app/pilot-login/route.ts', {
    '@/lib/supabase/server': { loginClient: assert.fail },
    '../privacy/page': privacy, '../cookies/page': cookies,
  });
  const read = async suffix => {
    const response = await GET(new Request('https://example.test/pilot-login' + suffix));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    return response.text();
  };
  const login = await read('');
  const landing = new URL((await visit('/',session(false))).headers.get('location'));
  assert.equal(landing.search, '?notice=coming-soon');
  const coming = await read(landing.search);
  assert.match(coming,/Coming soon/);
  assert.doesNotMatch(coming,/<form|<script|href="\/products/);
  assert.match(login, /notice=privacy/);
  assert.match(login, /notice=cookies/);
  assert.equal(await read('?notice=admin'), login);
  assert.ok((await read('?notice=privacy')).includes(render(privacy.default()).replaceAll('href="/cookies"', 'href="/pilot-login?notice=cookies"')));
  assert.ok((await read('?notice=cookies')).includes(render(cookies.default())));
  for (const path of ['/privacy','/cookies','/marketplace']) {
    assert.equal((await visit(path,session(false))).status,307);
  }
});

test('server client rejects revoked or unverifiable users independently of proxy', async () => {
  for (const client of [session(false),session("true"),{...session(true),rpc:async()=>{throw Error('offline')}}]) {
    const {createClient} = loadTypescript('lib/supabase/server.ts',{
      '@/lib/pilot-access':{...access,stagingConfig:()=>({})},
      'next/headers':{cookies:async()=>({})},'next/navigation':{notFound(){throw Error('denied')}},
      '@supabase/ssr':{createServerClient:()=>client},
    });
    await assert.rejects(createClient(),/denied/);
  }
});

test('registration, recovery, resend and live or test Stripe keys cannot enable pilot delivery',async () => {
  const actions = loadTypescript('app/auth/actions.ts',{
    'next/navigation':{redirect(){throw Error('disabled')}},
    '@/lib/supabase/server':{createClient:assert.fail},
  });
  assert.match((await actions.signup(new FormData())).error,/disabled/);
  for (const action of [actions.requestPasswordReset,actions.resendSignupConfirmation]) {
    await assert.rejects(action(new FormData()),/disabled/);
  }
  assert.throws(loadTypescript('lib/stripe.ts').getStripe,/disabled/);
});

test('Netlify build guard refuses inherited secrets, wrong project and preview builds', async () => {
  const {checkPilot} = await import('../scripts/check-pilot.mjs');
  const env = {
    PILOT_ORIGIN:'https://fixture.netlify.app', PILOT_BRANCH:'staging/private-listers-9441',
    PILOT_PROJECT_REF:'ueqwzpuiuidihzhtbmvo', NEXT_PUBLIC_PILOT_PROJECT_REF:'ueqwzpuiuidihzhtbmvo',
    SITE_ID:'fixture', PILOT_SITE_ID:'fixture', CONTEXT:'production', BRANCH:'staging/private-listers-9441',
    URL:'https://fixture.netlify.app', NEXT_PUBLIC_SITE_URL:'https://fixture.netlify.app',
    NEXT_PUBLIC_SUPABASE_URL:'https://ueqwzpuiuidihzhtbmvo.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
  };
  checkPilot(env);
  for (const patch of [{SITE_ID:'prod'},{CONTEXT:'deploy-preview'},{STRIPE_SECRET_KEY:'x'},{SMTP_HOST:'x'}, {PILOT_SERVICE_ROLE_KEY:'x'}, {NEXT_PUBLIC_PILOT_SERVICE_ROLE_KEY:'x'},
    {NEXT_PUBLIC_SUPABASE_URL:'https://other.supabase.co'},{SUPABASE_SERVICE_ROLE_KEY:'x'}]) {
    assert.throws(()=>checkPilot({...env,...patch}));
  }
});

test('standalone password login requires same origin and live membership before redirect',async t => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  const origin = 'https://fixture.netlify.app';
  process.env.NEXT_PUBLIC_SITE_URL = origin;
  t.after(()=>{ if(previous===undefined) delete process.env.NEXT_PUBLIC_SITE_URL; else process.env.NEXT_PUBLIC_SITE_URL=previous; });
  const client = session(false);
  let logins=0, denied=0;
  client.auth.signInWithPassword=async()=>{logins++;return {error:null}};
  client.auth.signOut=async()=>{denied++};
  const {POST} = loadTypescript('app/pilot-login/route.ts',{
    '@/lib/supabase/server':{loginClient:async()=>client},
  });
  const login = from => POST(new Request(origin+'/pilot-login',{
    method:'POST',headers:{origin:from},body:new URLSearchParams({email:'user@example.invalid',password:'test'}),
  }));
  assert.equal((await login('https://other.invalid')).status,403);
  assert.equal(logins,0);
  assert.equal((await login(origin)).status,403);
  assert.equal(denied,1);
  client.rpc=session(true).rpc;
  assert.equal((await login(origin)).headers.get('location'),origin+'/account');
});

test('public admission build keeps trading endpoints locked and normal server sessions available',async()=>{
  const deps={
    '@/lib/private-pilot':{INVITATION_ONLY:false,PRIVATE_PILOT:true},
    '@/lib/pilot-access':{...access,stagingConfig:()=>({})},
    '@supabase/ssr':{createServerClient:()=>session(false,null)},
    'next/headers':{cookies:async()=>({})},
  };
  const {proxy}=loadTypescript('proxy.ts',deps);
  for(const path of ['/checkout','/api/stripe/webhook','/lister/stripe-connect','/pilot-login','/pilot-access']){
    assert.equal((await proxy(new NextRequest('https://example.com'+path))).status,404);
  }
  assert.equal((await proxy(new NextRequest('https://example.com/auth/signup'))).status,200);
  const {createClient}=loadTypescript('lib/supabase/server.ts',deps);
  assert.ok(await createClient());
});
