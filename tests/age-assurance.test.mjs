import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadTypescript } from './helpers/load-typescript.mjs';

function fixture({ age = null, status = 'active', error = null, signedOut = false } = {}) {
  const calls = [];
  const profile = { account_status: status, age_18_plus_confirmed_at: age };
  const db = { auth: { getUser: async () => ({ data: { user: signedOut ? null : { id: 'self', user_metadata: { age_18_plus_confirmed: true, age_18_plus_confirmed_at: '2026-01-01' } } }, error: null }) }, from(table) {
    calls.push(['from', table]);
    return { select(...args) { calls.push(['select', ...args]); return this; }, eq(...args) { calls.push(['eq', ...args]); return this; },
      async maybeSingle() { return { data: table === 'profiles' ? profile : { role: 'lister' }, error }; } };
  } };
  const deps = {
    '@/lib/supabase/server': { createClient: async () => db },
    'next/headers': { headers: async () => new Headers() },
    'next/navigation': { redirect(url) { throw new Error(`REDIRECT:${url}`); } },
    'next/cache': { revalidatePath() {} },
    'next/server': { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } },
  };
  return { db, calls, deps, guard: loadTypescript('lib/auth/require-user.ts', deps) };
}

test('profile authorization fails closed; editable metadata never confirms age', async () => {
  for (const age of [null, '', 'infinity', '-infinity', 'invalid', true]) {
    const f = fixture({ age });
    await assert.rejects(f.guard.requireUser(), /REDIRECT:\/account\/confirm-age/);
    await assert.rejects(f.guard.requireRole('lister'), /REDIRECT:\/account\/confirm-age/);
    await f.guard.requireUser({ allowUnconfirmed: true });
    assert.ok(f.calls.some(c => c[0] === 'eq' && c[1] === 'id' && c[2] === 'self'));
  }
  await fixture({ age: '2026-11-01T00:00:00Z' }).guard.requireUser();
  await assert.rejects(fixture({ error: { message: 'private' } }).guard.requireUser(), /could not be verified/);
  await assert.rejects(fixture({ status: 'closed' }).guard.requireUser({ allowUnconfirmed: true }), /auth\/blocked/);
  await assert.rejects(fixture({ signedOut: true }).guard.requireUser({ allowUnconfirmed: true }), /auth\/login/);
});

test('direct application API mutations reject unconfirmed or inactive accounts', async () => {
  for (const file of ['app/api/favourites/route.ts', 'app/api/church-locator/details/route.ts', 'app/api/church-locator/autocomplete/route.ts']) {
    for (const options of [{}, { error: {} }, { age: '2026-01-01', status: 'closed' }]) {
      const f = fixture(options);
      const api = loadTypescript(file, f.deps);
      for (const method of file.includes('favourites') ? ['POST', 'DELETE'] : ['POST']) {
        const result = await api[method]({ json() { assert.fail('must stop before reading body or external API'); } });
        assert.equal(result.status, 403);
        assert.equal(result.body.next, '/account/confirm-age');
        assert.equal(f.calls.some(c => c[0] === 'from' && c[1] !== 'profiles'), false);
      }
    }
  }
});

test('privileged checkout and seller writes cannot bypass the shared guard', async () => {
  for (const [file, action] of [['app/checkout/actions.ts', 'startCheckout'], ['app/lister/apply/actions.ts', 'saveSellerLegalProfile']]) {
    const f = fixture();
    const mod = loadTypescript(file, { ...f.deps, '@/lib/auth/require-user': f.guard,
    '@/lib/private-pilot': { PRIVATE_PILOT: false }, // Exercise the underlying non-pilot flow.
      '@/lib/supabase/admin': { createAdminClient() { assert.fail('must gate before privileged client'); } },
      '@/lib/stripe': { getStripe() { assert.fail('must gate before payments'); } },
    });
    const form = new FormData();
    for (const [key, value] of Object.entries({ accept_terms: 'on', basket: JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', quantity: 1 }]), delivery_recipient_name: 'Alex', delivery_address_line1: '10 Test Road', delivery_city: 'London', delivery_postcode: 'SW1A 1AA', delivery_country: 'GB' })) form.set(key, value);
    await assert.rejects(mod[action](form), /REDIRECT:\/account\/confirm-age/);
  }
});

test('existing-user declaration is explicit, self-bound, active-only and retry-safe', async () => {
  for (const declared of ['', 'true', 'on']) {
    const f = fixture();
    const writes = [];
    const query = { update(v) { writes.push(['update', v]); return this; }, eq(...v) { writes.push(['eq', ...v]); return this; }, is(...v) { writes.push(['is', ...v]); return this; }, async select() { return { data: [{ id: 'self' }], error: null }; } };
    const action = loadTypescript('app/account/confirm-age/actions.ts', { ...f.deps, '@/lib/auth/require-user': f.guard,
      '@/lib/supabase/admin': { createAdminClient: () => ({ from: table => { assert.equal(table, 'profiles'); return query; } }) },
    }).confirmAge;
    const form = new FormData();
    form.set('age_18_plus_confirmed', declared); form.set('user_id', 'victim'); form.set('age_18_plus_confirmed_at', 'infinity');
    await assert.rejects(action(form), declared === 'on' ? /REDIRECT:\/account$/ : /REDIRECT:\/account\/confirm-age\?error=/);
    assert.equal(writes.length > 0, declared === 'on');
    if (declared === 'on') {
      assert.ok(writes.some(v => v[0] === 'eq' && v[1] === 'id' && v[2] === 'self'));
      assert.ok(writes.some(v => v[0] === 'eq' && v[1] === 'account_status' && v[2] === 'active'));
      assert.ok(writes.some(v => v[0] === 'is' && v[1] === 'age_18_plus_confirmed_at' && v[2] === null));
      assert.ok(Number.isFinite(Date.parse(writes[0][1].age_18_plus_confirmed_at)));
    }
  }
});

test('public marketplace and product pages retain public clients without account guards', () => {
  for (const file of ['app/marketplace/page.tsx', 'app/products/[id]/page.tsx']) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /requireUser|requireRole|isAdultConfirmed/);
  }
  const ui = fs.readFileSync('components/customer-onboarding.tsx', 'utf8');
  assert.doesNotMatch(ui, /faithOptions|interestOptions|readSetup|writeSetup/);
  assert.match(ui, /name="age_18_plus_confirmed"/);
});

test('confirmation write errors and zero-row writes never claim success', async () => {
  for (const writeResult of [{ data: null, error: { message: 'private' } }, { data: [], error: null }]) {
    const f = fixture();
    const q = { update() { return this; }, eq() { return this; }, is() { return this; }, select: async () => writeResult };
    const { confirmAge } = loadTypescript('app/account/confirm-age/actions.ts', { ...f.deps, '@/lib/auth/require-user': f.guard,
      '@/lib/supabase/admin': { createAdminClient: () => ({ from: () => q }) },
    });
    const form = new FormData(); form.set('age_18_plus_confirmed', 'on');
    await assert.rejects(confirmAge(form), /REDIRECT:\/account\/confirm-age\?error=/);
  }
});

test('already-confirmed accounts can safely retry without rewriting the timestamp', async () => {
  const f = fixture({ age: '2026-01-01T00:00:00Z' });
  const q = { update() { return this; }, eq() { return this; }, is() { return this; }, select: async () => ({ data: [], error: null }) };
  const { confirmAge } = loadTypescript('app/account/confirm-age/actions.ts', { ...f.deps, '@/lib/auth/require-user': f.guard,
    '@/lib/supabase/admin': { createAdminClient: () => ({ from: () => q }) },
  });
  const form = new FormData(); form.set('age_18_plus_confirmed', 'on');
  await assert.rejects(confirmAge(form), /REDIRECT:\/account$/);
  form.set('next','/basket');
  await assert.rejects(confirmAge(form), /REDIRECT:\/basket$/);
  form.set('next','//attacker.invalid');
  await assert.rejects(confirmAge(form), /REDIRECT:\/account$/);
});

test('rendered signup shows an unchecked required declaration before signup fields', () => {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('components/customer-onboarding.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const deps = {
    react: React, 'react/jsx-runtime': jsxRuntime,
    'next/link': { __esModule: true, default: props => React.createElement('a', props) },
    'next/navigation': { useRouter: () => ({}) },
    '@/app/auth/actions': { signup() { assert.fail('must not submit on render'); } },
    '@/components/password-input': { PasswordInput: 'input' },
    './customer-onboarding.module.css': { __esModule: true, default: {} },
  };
  vm.runInNewContext(code, { exports, require: name => deps[name] });
  const html = renderToStaticMarkup(React.createElement(exports.CustomerOnboarding, {}));
  assert.match(html, /I confirm I am aged 18 or over/);
  assert.match(html, /type="checkbox" required=""/);
  assert.doesNotMatch(html, /checked=""|radiogroup|name="email"|What does your faith journey/);
  assert.match(html, /href="\/marketplace"/);
});

test('legacy setup URL authenticates and checks age before its fixed account redirect', async () => {
  for (const [options, destination] of [[{ signedOut: true }, '/auth/login'], [{}, '/account/confirm-age'], [{ age: '2026-11-01', status: 'closed' }, '/auth/blocked'], [{ age: '2026-11-01' }, '/account']]) {
    const f = fixture(options);
    const page = loadTypescript('app/account/setup/page.tsx', { ...f.deps, '@/lib/auth/require-user': f.guard }).default;
    await assert.rejects(page(), error => destination === "/account" ? error.message === "REDIRECT:/account" : error.message.startsWith(`REDIRECT:${destination}`));
  }
});

test('header and account contain no setup banner or questionnaire links', () => {
  for (const file of ['components/site-header.tsx', 'app/account/page.tsx']) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /CustomerSetupReminder|customer_setup_complete|account\/setup|Finish setting up/);
  }
});
