// Local production build only. No hosted credentials, invitations or writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const base = 'http://127.0.0.1:4128';
assert.equal(process.env.NEXT_PUBLIC_PILOT_PROJECT_REF, 'holyhubpilotfixture1');
const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '4128'], {stdio:'inherit'});
async function check(path, code, expected, method='GET') {
  const response = await fetch(base + path, {method, redirect:'manual',signal:AbortSignal.timeout(8000)});
  assert.equal(response.status, code, path);
  const body = await response.text();
  if (code === 307) assert.equal(new URL(response.headers.get('location'),base).href, base + expected);
  if (code === 200) {
    assert.match(body, expected);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  }
  console.log('PASS',method,path,code);
}
try {
  for (let n=0; n<100; n++) {
    assert.equal(server.exitCode,null);
    try { await fetch(base+'/pilot-login',{signal:AbortSignal.timeout(1500)}); break; }
    catch { await pause(100); }
  }
  assert.equal(server.exitCode,null);
  await check('/',307,'/pilot-login?notice=coming-soon');
  await check('/pilot-login?notice=coming-soon',200,/Coming soon/);
  await check('/pilot-login',200,/Invited lister sign-in/);
  await check('/pilot-access',200,/Open the full private link/);
  await check('/pilot-access',403,undefined,'POST');
  await check('/auth/forgot-password',404);
  await check('/auth/signup',404,undefined,'POST');
  await check('/pilot-login?notice=privacy',200,/Privacy Notice/);
  await check('/pilot-login?notice=cookies',200,/Cookie/);
  for (const path of ['/lister','/lister/onboarding','/lister/products/new','/marketplace','/admin','/account']) {
    await check(path,307,'/pilot-login');
  }
  for (const path of ['/auth/signup','/checkout','/api/stripe/webhook','/lister/stripe-connect','/admin/payments']) {
    await check(path,404);
  }
  await check('/api/private-images/product-images-private/example/draft.png',403);
  await check('/lister/products/new',403,undefined,'POST');
  await check('/api/stripe/webhook',404,undefined,'POST');
} finally {
  server.kill();
}
