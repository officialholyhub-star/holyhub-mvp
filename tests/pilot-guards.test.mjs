import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypescript } from './helpers/load-typescript.mjs';

// Exercise the shipped switches independently of the open-marketplace fixtures.
function pilotModule(file) {
  const calls = [];
  function unexpected() {
    calls.push('external dependency');
    throw Error('Pilot guard did not run first');
  }
  const actions = loadTypescript(file, {
    'next/navigation': { redirect(path) { throw Error(path); } },
    'next/server': { NextResponse: Response },
    'next/cache': { revalidatePath: unexpected },
    'next/headers': { headers: unexpected, cookies: unexpected },
    '@/lib/auth/require-user': { requireUser: unexpected, requireRole: unexpected },
    '@/lib/supabase/server': { createClient: unexpected },
    '@/lib/supabase/admin': { createAdminClient: unexpected },
    '@/lib/stripe': { getStripe: unexpected },
    '@/lib/stripe-processing-fee': {},
    '@/lib/payment-operations': {},
    '@/lib/stripe-connect-server': {},
  });
  return { actions, calls };
}

test('invitation-only mode blocks public signup and recovery before contacting Auth', async () => {
  const { actions, calls } = pilotModule('app/auth/actions.ts');
  assert.equal((await actions.signup(new FormData())).error, 'Registration is disabled.');
  for (const name of ['login', 'requestPasswordReset', 'updatePassword', 'resendSignupConfirmation']) {
    await assert.rejects(actions[name](new FormData()), { message: '/account' });
  }
  assert.equal(calls.length, 0);
});

for (const [path, action] of [
  ['account', 'updateEmail'],
  ['admin/payments', 'managePayments'],
  ['lister/orders', 'updateSellerFulfilment'],
  ['lister/stripe-connect', 'startStripeConnect'],
]) {
  test('private pilot blocks ' + action + ' before external access', async () => {
    const { actions, calls } = pilotModule('app/' + path + '/actions.ts');
    await assert.rejects(actions[action](new FormData()), { message: '/account' });
    assert.equal(calls.length, 0);
  });
}

test('private pilot rejects a webhook without reading its body or calling Stripe', async () => {
  const { actions, calls } = pilotModule('app/api/stripe/webhook/route.ts');
  const response = await actions.POST({ text() { assert.fail('Webhook body read'); } });
  assert.equal(response.status, 404);
  assert.equal(calls.length, 0);
});
