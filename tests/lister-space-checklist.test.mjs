import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { load, page, query, render } from './helpers/render-progress.mjs';

const ready = {
  identity: { state: 'complete' },
  dispatch: { state: 'complete', detail: 'Dispatch within 4 working days' },
  terms: { state: 'complete', detail: 'Reviewed version' },
  ready: true,
};
const { ListerSetupChecklist } = load('components/lister-setup-checklist.tsx');
const checklist = input => render(React.createElement(ListerSetupChecklist, input));

test('seller checklist reports completion and provides links into existing setup routes', () => {
  const html = checklist({
    shop: { business_name: 'Local fixture shop' },
    shopError: false,
    activation: ready,
    products: [{ id: 'product', review_status: 'approved', is_published: true }],
    catalogueError: false,
    stripeStatus: 'ready',
  });
  assert.match(html, /6 of 6 complete/);
  assert.match(html, /6 of 6 seller setup steps complete/);
  assert.match(html, /Completed · Verified/);
  assert.match(html, /Approved and published/);
  assert.match(html, /href="\/lister\/legal-details"/);
  assert.match(html, /href="\/lister\/products"/);
});

test('seller checklist distinguishes HolyHub waits from actionable setup and returned products', () => {
  const html = checklist({
    shop: { business_name: 'Local fixture shop' },
    shopError: false,
    activation: {
      identity: { state: 'pending_review' },
      dispatch: { state: 'action_required', reason: 'invalid' },
      terms: { state: 'waiting' },
      ready: false,
    },
    products: [{ id: 'returned', review_status: 'rejected', is_published: false, review_reason: 'Add a clear product photo.' }],
    catalogueError: false,
  });
  assert.match(html, /1 of 6 complete/);
  assert.match(html, /Pending · Waiting for HolyHub verification/);
  assert.match(html, /Needs attention · Dispatch promise needs correcting/);
  assert.match(html, /Pending · Waiting for HolyHub — final Terms are under legal review/);
  assert.match(html, /Changes needed/);
  assert.match(html, /Add a clear product photo/);
  assert.match(html, /href="\/lister\/products\/returned\/edit"/);
});

test('failed reads remain pending instead of appearing complete', () => {
  const html = checklist({
    shop: null,
    shopError: true,
    activation: {
      identity: { state: 'error' },
      dispatch: { state: 'error' },
      terms: { state: 'error' },
      ready: false,
    },
    products: [],
    catalogueError: true,
  });
  assert.match(html, /0 of 6 complete/);
  assert.equal((html.match(/Pending · Status unavailable/g) ?? []).length, 5);
  assert.doesNotMatch(html, /Completed ·/);
});

test('Lister Space renders an inline welcome and checklist instead of the welcome dialog', async () => {
  const supabase = {
    from(table) {
      const result = table === 'lister_storefronts'
        ? { data: null, error: null }
        : table === 'products'
          ? { data: [], error: null }
          : { count: 0, error: null };
      return query(result);
    },
  };
  const html = await page('app/lister/page.tsx', supabase, {}, {
    '@/lib/lister-activation': { loadListerActivation: async () => ({ ...ready, identity: { state: 'action_required', reason: 'missing' }, dispatch: { state: 'action_required', reason: 'missing' }, terms: { state: 'waiting' }, ready: false }) },
    '@/lib/fulfilment-summary': { getSellerFulfilmentSummary: async () => null },
    '@/lib/read-all-rows': { readAllRows: async () => ({ data: [], error: null }) },
    '@/components/listing-stage': { ListingStage: () => null },
    '@/components/holyhub-icon': { HolyHubIcon: () => null },
  });
  assert.match(html, /Welcome to your HolyHub Lister Space/);
  assert.match(html, /A clear path to getting started/);
  assert.match(html, /0 of 6 seller setup steps complete/);
  assert.doesNotMatch(html, /<dialog|welcome-dialog/);
});

test('admin lister readiness includes aggregated shop and product progress bars', async () => {
  const rows = {
    lister_applications: [{ id: 'app-a', user_id: 'a', status: 'approved' }],
    user_roles: [{ user_id: 'a' }, { user_id: 'b' }, { user_id: 'c' }],
    lister_storefronts: [{ user_id: 'a' }, { user_id: 'b' }],
    products: [{ id: 'p', lister_user_id: 'a', review_status: 'approved', is_published: true }],
  };
  const supabase = {
    from(table) {
      let countOnly = false;
      const filters = {};
      const builder = {
        select(_fields, options) { countOnly = Boolean(options?.head); return this; },
        eq(key, value) { filters[key] = value; return this; },
        order() { return this; },
        range() { return this; },
        then(resolve) {
          const counts = table === 'products'
            ? filters.review_status === 'rejected' ? 0 : 1
            : table === 'seller_orders' ? 0 : 1;
          return Promise.resolve({ data: countOnly ? null : rows[table] ?? [], count: countOnly ? counts : null, error: null }).then(resolve);
        },
      };
      return builder;
    },
  };
  const html = await page('app/admin/page.tsx', supabase);
  assert.match(html, /2 of 3 lister shop profiles saved/);
  assert.match(html, /1 of 3 listers have prepared approved products/);
  assert.match(html, /Shop profiles saved/);
  assert.match(html, /Approved products prepared/);
});
