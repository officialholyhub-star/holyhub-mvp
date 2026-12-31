import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './helpers/render-progress.mjs';

function fixture() {
  const tab = new Map();
  let clock = 1000;
  const api = load('lib/form-drafts.ts', {}, {
    Date: {now: () => clock},
    sessionStorage: {
      get length() { return tab.size; },
      key: i => [...tab.keys()][i],
      getItem: k => tab.get(k), removeItem: k => tab.delete(k), setItem: (k,v) => tab.set(k,v),
    },
  });
  return {tab, ...api, tick: ms => { clock += ms; }};
}

test('shop copies migrate only editable fields and expire even if the form is idle', () => {
  const {tab, readDraft, writeDraft, tick, DRAFT_MAX_AGE} = fixture();
  const key = 'hh-shop-draft-a';
  tab.set(key, JSON.stringify({shop_revision:'3',business_name:'Saved',password:'exclude', '$ACTION_ref':'exclude'}));
  const copy = readDraft(key);
  assert.equal(copy.business_name[0],'Saved');
  assert.equal(copy.shop_revision[0],'3');
  assert.doesNotMatch(tab.get(key), /exclude/);
  tick(DRAFT_MAX_AGE-1);
  writeDraft(key, copy);
  tick(1);
  assert.equal(readDraft(key),null);
  assert.equal(tab.has(key),false);
});

test('logout clears private tab copies and late pagehide writes cannot recreate them', () => {
  const {tab, writeDraft, clearTabDrafts} = fixture();
  tab.set('unrelated','keep');
  for (const kind of ['product-draft','shop-draft','legal','application','returns','account-email','delivery']) {
    writeDraft('hh-'+kind+'-owner',{name:['Private']});
  }
  clearTabDrafts();
  writeDraft('hh-product-draft-owner',{name:['Late']});
  assert.deepEqual([...tab.entries()],[['unrelated','keep']]);
});
