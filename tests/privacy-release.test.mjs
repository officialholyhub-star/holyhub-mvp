import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import { loadTypescript } from './helpers/load-typescript.mjs';

test('signed-in visitors to signup go straight to their account', async () => {
  const code = ts.transpileModule(fs.readFileSync('app/auth/signup/page.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const modules = {
    'react/jsx-runtime': { jsx: () => assert.fail('Rendered signup') },
    'next/navigation': { redirect: path => { throw Error('REDIRECT ' + path); } },
    '@/components/customer-onboarding': {},
    '@/lib/supabase/server': { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'buyer' } } }) } }) },
  };
  vm.runInNewContext(code, { exports, require: name => modules[name] });
  await assert.rejects(exports.default({ searchParams: Promise.resolve({}) }), /REDIRECT \/account$/);
});

test('Stripe client refuses live or unrecognised keys before SDK initialisation', () => {
  const code = ts.transpileModule(fs.readFileSync('lib/stripe.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  for (const key of ['sk_live_fixture', 'rk_live_fixture', 'unknown', 'sk_test_fixture']) {
    const exports = {};
    vm.runInNewContext(code, { exports, process: { env: { STRIPE_SECRET_KEY: key } }, require: () => ({ default: class {} }) });
    if (key.startsWith('sk_test_')) assert.ok(exports.getStripe());
    else assert.throws(exports.getStripe, /test key/);
  }
});

test('private preview uses the session and never caches a denial or download', async () => {
  const owner = '12345678-1234-1234-1234-123456789abc';
  let allowed = false;
  const { GET } = loadTypescript('app/api/private-images/[bucket]/[owner]/[filename]/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/supabase/server': { createClient: async () => ({ storage: { from(bucket) {
      assert.equal(bucket, 'lister-logos-private');
      return { download: async path => {
        assert.equal(path, owner + '/logo.png');
        return allowed ? { data: new Blob(['test'], { type: 'image/png' }) } : { error: 'denied' };
      } };
    } } }) },
  });
  for (allowed of [false, true]) {
    const res = await GET(null, { params: Promise.resolve({ bucket: 'lister-logos-private', owner, filename: 'logo.png' }) });
    assert.equal(res.status, allowed ? 200 : 404);
    assert.match(res.headers.get('cache-control'), /no-store/);
    if (allowed) assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  }
});
