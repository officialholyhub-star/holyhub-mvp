import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypescript } from './helpers/load-typescript.mjs';
import { readFileSync } from 'node:fs';

const connect = loadTypescript('lib/stripe-connect.ts');

test('every Stripe Express status classifies from verified account facts', () => {
  assert.equal(connect.classifyStripeConnectStatus(null).status, 'not_started');
  assert.equal(connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:'GB', details_submitted:false, charges_enabled:false,
    payouts_enabled:false, requirements:{currently_due:[],past_due:[]},
  }).status, 'incomplete');
  assert.equal(connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:'GB', details_submitted:true, charges_enabled:true,
    payouts_enabled:true, requirements:{currently_due:['external_account'],past_due:[]},
  }).status, 'needs_attention');
  assert.equal(connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:'GB', details_submitted:true, charges_enabled:false,
    payouts_enabled:false, requirements:{currently_due:[],past_due:[],pending_verification:['individual.verification.document']},
  }).status, 'under_review');
  assert.equal(connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:'US', details_submitted:true, charges_enabled:true,
    payouts_enabled:true, capabilities:{transfers:'active'},
  }, 'GB').status, 'under_review');
  assert.equal(connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:'GB', details_submitted:true, charges_enabled:true,
    payouts_enabled:true, capabilities:{transfers:'active'},
  }, 'GB').status, 'ready');
});

test('uncertain Stripe facts fail closed and API uncertainty is never verification failure', () => {
  const uncertain = connect.classifyStripeConnectStatus({
    id:'acct_fixture', country:null, details_submitted:null, charges_enabled:null, payouts_enabled:null,
  });
  assert.equal(uncertain.status, 'needs_attention');
  assert.equal(uncertain.available, false);
});

test('Stripe mapping reassignment is rejected and account IDs remain seller-owned', () => {
  assert.doesNotThrow(() => connect.assertSafeStripeAccountMapping(
    {seller_user_id:'alice',stripe_account_id:'acct_alice'}, 'alice', 'acct_alice',
  ));
  assert.throws(() => connect.assertSafeStripeAccountMapping(
    {seller_user_id:'alice',stripe_account_id:'acct_alice'}, 'alice', 'acct_bob',
  ));
  assert.throws(() => connect.assertSafeStripeAccountMapping(
    {seller_user_id:'alice',stripe_account_id:'acct_alice'}, 'bob', 'acct_alice',
  ));
  assert.throws(() => connect.assertSafeStripeAccountMapping(null, 'alice', 'user_supplied'));
});

test('admin aggregates omit account identifiers and include all outstanding statuses', () => {
  const counts = connect.aggregateStripeConnectStatuses([
    {connect_status:null},{connect_status:'incomplete'},{connect_status:'under_review'},
    {connect_status:'needs_attention'},{connect_status:'ready'},
  ]);
  assert.equal(counts.not_started, 1);
  assert.equal(counts.incomplete, 1);
  assert.equal(counts.under_review, 1);
  assert.equal(counts.needs_attention, 1);
  assert.equal(counts.ready, 1);
});

test('return URLs do not imply verification and approved countries stay explicit', () => {
  assert.equal(connect.stripeConnectStatusLabel('ready'), 'Ready');
  const server = loadTypescript('lib/stripe-connect-server.ts', {
    '@/lib/supabase/admin': {createAdminClient:()=>{throw new Error('No database in unit test');}},
  });
  const old = process.env.HOLYHUB_STRIPE_EXPRESS_COUNTRIES;
  process.env.HOLYHUB_STRIPE_EXPRESS_COUNTRIES = 'GB,IE';
  assert.deepEqual([...server.approvedStripeCountries()], ['GB','IE']);
  assert.equal(server.legalCountryToStripeCountry('United Kingdom'), 'GB');
  assert.equal(server.legalCountryToStripeCountry('Unknown jurisdiction'), null);
  assert.equal(server.classifyAndSaveFacts({
    id:'acct_uk', country:'GB', details_submitted:true, charges_enabled:true,
    payouts_enabled:true, capabilities:{transfers:'active'},
  }, 'United Kingdom').status, 'ready');
  if (old == null) delete process.env.HOLYHUB_STRIPE_EXPRESS_COUNTRIES;
  else process.env.HOLYHUB_STRIPE_EXPRESS_COUNTRIES = old;
});

test('wrong-role Stripe Connect actions are denied before any Stripe account request', async () => {
  let stripeCalls = 0;
  const { startStripeConnect } = loadTypescript('app/lister/stripe-connect/actions.ts', {
    '@/lib/private-pilot': { PRIVATE_PILOT: false },
    'next/navigation': {redirect:()=>{}},
    'next/cache': {revalidatePath:()=>{}},
    '@/lib/auth/require-user': {requireRole: async role=>{assert.equal(role,'lister');throw new Error('wrong role');}},
    '@/lib/stripe': {getStripe:()=>({accounts:{create:async()=>{stripeCalls += 1; throw new Error('must not run');}}})},
    '@/lib/supabase/admin': {createAdminClient:()=>({})},
  });
  await assert.rejects(startStripeConnect(), /wrong role/);
  assert.equal(stripeCalls, 0);
});

test('seller Stripe account creation requires a verified legal profile and country', async () => {
  let stripeCalls = 0;
  const supabase = {
    from(table) {
      assert.equal(table, 'seller_legal_profiles');
      return {
        select(){return this},
        eq(){return this},
        maybeSingle:async()=>({data:{verification_status:'pending',country:'GB'},error:null}),
      };
    },
  };
  const { startStripeConnect } = loadTypescript('app/lister/stripe-connect/actions.ts', {
    '@/lib/private-pilot': { PRIVATE_PILOT: false },
    'next/navigation': {redirect: path=>{throw new Error(path)}},
    'next/cache': {revalidatePath:()=>{}},
    '@/lib/auth/require-user': {requireRole:async()=>({supabase,user:{id:'alice'}})},
    '@/lib/stripe': {getStripe:()=>({accounts:{create:async()=>{stripeCalls += 1;return {id:'acct_mock'}}}})},
    '@/lib/supabase/admin': {createAdminClient:()=>({from:()=>({insert(){throw new Error('must not reserve')}})})},
    '@/lib/seller-legal': {SELLER_LEGAL_FIELDS:'verification_status,country'},
    '@/lib/stripe-connect-server': {
      approvedStripeCountries:()=>new Set(['GB']),
      legalCountryToStripeCountry:()=> 'GB',
      loadSellerStripeMappingWithClient:async()=>null,
      reconcileSellerStripeMapping:async()=>{},
    },
  });
  await assert.rejects(startStripeConnect(), /Verify%20your%20seller/i);
  assert.equal(stripeCalls, 0);
});

test('concurrent Stripe setup is reservation-atomic and never inserts incomplete accounts into transfer mappings', async () => {
  let stripeCalls = 0;
  let reservedTable = '';
  const reservation = {
    insert(values) {
      reservedTable = 'seller_stripe_connect_accounts';
      assert.equal(values.stripe_account_id, null);
      return {select(){return this},maybeSingle:async()=>({data:{seller_user_id:'alice'},error:{code:'23505'}})};
    },
  };
  const admin = {from(table){assert.equal(table,'seller_stripe_connect_accounts');return reservation}};
  const supabase = {from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:{verification_status:'verified',country:'GB'},error:null})}}};
  const { startStripeConnect } = loadTypescript('app/lister/stripe-connect/actions.ts', {
    '@/lib/private-pilot': { PRIVATE_PILOT: false },
    'next/navigation': {redirect:path=>{throw new Error(path)}},
    'next/cache': {revalidatePath:()=>{}},
    '@/lib/auth/require-user': {requireRole:async()=>({supabase,user:{id:'alice'}})},
    '@/lib/stripe': {getStripe:()=>({accounts:{create:async()=>{stripeCalls += 1;return {id:'acct_mock'}}}})},
    '@/lib/supabase/admin': {createAdminClient:()=>admin},
    '@/lib/seller-legal': {SELLER_LEGAL_FIELDS:'verification_status,country'},
    '@/lib/stripe-connect-server': {
      approvedStripeCountries:()=>new Set(['GB']),
      legalCountryToStripeCountry:()=> 'GB',
      loadSellerStripeMappingWithClient:async()=>null,
      reconcileSellerStripeMapping:async()=>{},
    },
  });
  await assert.rejects(startStripeConnect(), /lister\/stripe-connect/);
  assert.equal(stripeCalls, 0);
  assert.equal(reservedTable, 'seller_stripe_connect_accounts');
});

test('seller setup retries a failed database write with the same Stripe account request', async () => {
  const requests = [];
  const tables = [];
  let pending = null;
  let mappingWrites = 0;
  const admin = {
    from(table) {
      tables.push(table);
      if (table !== 'seller_stripe_connect_accounts') throw new Error(`Unexpected table ${table}`);
      return {
        insert(values) {
          assert.equal(pending, null);
          assert.equal(values.stripe_account_id, null);
          pending = values;
          return {select(){return this},maybeSingle:async()=>({data:values,error:null})};
        },
        update(values) {
          assert.equal(values.stripe_account_id, 'acct_mock');
          assert.equal(values.connect_status, 'incomplete');
          return {eq(){return this},is(){return this},select(){return this},maybeSingle:async()=>{
            mappingWrites += 1;
            if (mappingWrites === 1) return {data:null,error:{code:'connection_lost'}};
            pending = {...pending,...values};
            return {data:{seller_user_id:'alice'},error:null};
          }};
        },
      };
    },
  };
  const supabase = {from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:{verification_status:'verified',country:'GB'},error:null})}}};
  const { startStripeConnect } = loadTypescript('app/lister/stripe-connect/actions.ts', {
    '@/lib/private-pilot': { PRIVATE_PILOT: false },
    'next/navigation': {redirect:path=>{throw new Error(path)}},
    'next/cache': {revalidatePath:()=>{}},
    '@/lib/auth/require-user': {requireRole:async()=>({supabase,user:{id:'alice'}})},
    '@/lib/stripe': {getStripe:()=>({accounts:{create:async(params, options)=>{
      requests.push({ country: params.country, key: options.idempotencyKey });
      return {id:'acct_mock',country:'GB',details_submitted:false,charges_enabled:false,payouts_enabled:false};
    }}})},
    '@/lib/supabase/admin': {createAdminClient:()=>admin},
    '@/lib/seller-legal': {SELLER_LEGAL_FIELDS:'verification_status,country'},
    '@/lib/stripe-connect-server': {
      approvedStripeCountries:()=>new Set(['GB']),
      legalCountryToStripeCountry:()=> 'GB',
      loadSellerStripeMappingWithClient:async()=>pending,
    },
  });
  await assert.rejects(startStripeConnect(), /couldn%E2%80%99t%20start/);
  assert.equal(pending.stripe_account_id, null);
  await assert.rejects(startStripeConnect(), { message: '/lister/stripe-connect' });
  assert.equal(pending.stripe_account_id, 'acct_mock');
  assert.equal(requests.length, 2);
  assert.match(requests[0].key, /^[\da-f-]{36}$/);
  assert.deepEqual(requests[0], requests[1]);
  assert.ok(tables.every(table => table === 'seller_stripe_connect_accounts'));
  assert.doesNotMatch(tables.join(','), /seller_payment_accounts/);
});

test('migration separates onboarding mappings, backfills existing mappings fail-closed, and permits pending reservations', () => {
  const sql = readFileSync('supabase/migrations/20261216144515_a242_stripe_connect_status.sql','utf8');
  assert.match(sql,/create table public\.seller_stripe_connect_accounts/);
  assert.match(sql,/stripe_account_id text unique check \(stripe_account_id is null or stripe_account_id ~ '\^acct_'\)/);
  assert.match(sql,/insert into public\.seller_stripe_connect_accounts/);
  assert.match(sql,/from public\.seller_payment_accounts/);
  assert.match(sql,/\'needs_attention\'/);
  assert.doesNotMatch(sql,/insert into public\.seller_payment_accounts/);
});

test('deauthorized webhook uses event account context, never the application object ID', () => {
  const server = loadTypescript('lib/stripe-connect-server.ts', {
    '@/lib/supabase/admin': {createAdminClient:()=>{throw new Error('No database in unit test')}},
  });
  assert.equal(server.stripeConnectWebhookAccountId({
    type:'account.application.deauthorized',
    account:'acct_connected',
    data:{object:{id:'application_fixture'}},
  }), 'acct_connected');
  assert.equal(server.stripeConnectWebhookAccountId({
    type:'account.application.deauthorized',
    data:{object:{id:'application_fixture'}},
  }), null);
  assert.equal(server.stripeConnectWebhookAccountId({
    type:'account.updated',
    account:'acct_connected',
    data:{object:{id:'acct_connected'}},
  }), 'acct_connected');
  assert.equal(server.stripeConnectWebhookAccountId({
    type:'account.updated',
    account:'acct_other',
    data:{object:{id:'acct_connected'}},
  }), null);
});
