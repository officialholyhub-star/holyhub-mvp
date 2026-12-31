import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { load, query, render } from './helpers/render-progress.mjs';

test('basket stays visible through guest, age, blocked, active and pilot states', async () => {
  const item = {id:'book', name:'Fixture Book', price:10, listerId:'seller', listerName:'Books',
    deliveryOption:'free', deliveryCharge:0, quantity:1};
  let user = null, profile = null;
  const switches = {PRIVATE_PILOT:false, INVITATION_ONLY:false};
  const page = load('app/basket/page.tsx', {
    react: {...React, useSyncExternalStore: () => JSON.stringify([item])},
    '@/lib/private-pilot':switches,
    '@/lib/supabase/server':{createClient:async()=>({
      auth:{getUser:async()=>({data:{user}})}, from:()=>query({data:profile}),
    })},
    '@/lib/supabase/client':{}, '@/app/checkout/actions':{},
    '@/components/basket-seller-details':{BasketSellerDetails:()=>null},
  }).default;
  async function view() {
    const html = render(await page({searchParams:Promise.resolve({error:'Retry'})}));
    assert.match(html,/Fixture Book/);
    return html;
  }
  const guest = await view();
  assert.match(guest,/login\?next=\/basket/);
  assert.match(guest,/signup\?next=\/basket/);
  assert.doesNotMatch(guest,/delivery_address_line1/);
  user = {id:'buyer', user_metadata:{age_18_plus_confirmed:true}};
  profile = {account_status:'active', full_name:'Alex'};
  assert.match(await view(),/confirm-age\?next=\/basket/);
  profile.age_18_plus_confirmed_at = '2026-10-01';
  const delivery = await view();
  assert.match(delivery,/value="Alex"/);
  assert.match(delivery,/shipping address-line1/);
  profile.account_status = 'closed';
  assert.doesNotMatch(await view(), /delivery_address_line1|Alex/);
  switches.PRIVATE_PILOT = true;
  assert.match(await view(),/Checkout is paused/);
});

test('shop draft uses the authenticated owner and expected revision, excludes unrelated fields and rejects conflicts', async () => {
  let update, conflict = false;
  const db = {rpc(name,args) {
    assert.equal(name,'save_shop');
    update=args;
    return conflict ? {error:{code:'40001'}} : {data:5};
  }};
  const {advanceOnboarding} = load('app/lister/onboarding/actions.ts', {
    '@/lib/auth/require-user':{requireRole:async role=>{assert.equal(role,'lister');return {user:{id:'owner'},supabase:db};}},
    'next/headers':{cookies:async()=>({})},'next/navigation':{redirect(url){throw Error(decodeURIComponent(url));}},
  });
  const data = new FormData();
  for(const [k,v] of Object.entries({resume_step:'2',later:'1',shop_revision:'4',shop_updated_at:'',business_name:'Books',user_id:'other',password:'excluded',logo_url:'/api/private-images/lister-logos-private/owner/tmp-a.jpg'})) data.set(k,v);
  await assert.rejects(advanceOnboarding(data),/Shop draft saved/);
  assert.equal(update.p_revision,4);
  assert.equal(update.p_final,false);
  assert.equal(update.p_updated_at,null);
  assert.equal(update.p_fields.logo_url,data.get('logo_url'));
  assert.equal(update.p_fields.business_name,'Books');
  assert.equal(update.p_fields.password,undefined);
  assert.equal(update.p_fields.user_id,undefined);
  conflict = true;
  data.set('logo_url','/api/private-images/lister-logos-private/other/tmp-a.jpg');
  await assert.rejects(advanceOnboarding(data),/could not sync/);
  assert.equal(update.p_fields.logo_url,undefined);
});

test('retry details are scoped to one owner and expire after 30 minutes', () => {
  const tab = new Map();
  let now = 1000;
  const {readDraft,writeDraft} = load('lib/form-drafts.ts', {}, {
    Date: {now:()=>now},
    sessionStorage:{setItem:(k,v)=>tab.set(k,v),getItem:k=>tab.get(k),removeItem:k=>tab.delete(k)},
  });
  const lifetime=30*60*1000;
  writeDraft('hh-delivery-a',{delivery_city:['Leeds']});
  assert.equal(readDraft('hh-delivery-b',lifetime),null);
  assert.equal(readDraft('hh-delivery-a',lifetime).delivery_city[0],'Leeds');
  now += lifetime + 1;
  assert.equal(readDraft('hh-delivery-a',lifetime),null);
  assert.equal(tab.size,0);
});

test('approved application fills only gaps and a missing dispatch choice overrides prior progress', () => {
  const {shopDefaults,shopRequirements} = load('lib/shop-setup.ts');
  const application = {status:'approved',business_name:'Earlier',description:'Books',category_type:'Books',website_or_social:'https://instagram.com/books'};
  const shop = {business_name:'Saved',description:'',category_type:'Books',delivery_option:'free',delivery_charge:0};
  const filled = shopDefaults(shop,application);
  assert.equal(filled.business_name,'Saved');
  assert.equal(filled.description,'Books');
  assert.equal(shopRequirements(filled).join(','),'dispatch timeframe');
  assert.equal(shopDefaults(null,application).website_url,null);
  assert.equal(shopDefaults(null,{...application,status:'rejected'}),null);
});

test('final storefront save forwards the exact version and never retries a conflict as a direct write', async () => {
  const calls=[];
  const {saveStorefront} = load('app/lister/storefront/actions.ts',{
    '@/lib/auth/require-user': {requireRole:async role=>{
      assert.equal(role,'lister');
      return {user:{id:'seller'},supabase:{rpc:async (name,args)=>{
        calls.push({name,args});
        return {error:{code:'40001'}};
      }}};
    }},
    'next/cache':{}, 'next/navigation':{}, 'next/headers':{},
  });
  const form = new FormData();
  const stamp = '2026-12-28T01:21:22.123456+00:00';
  for (const [key,value] of Object.entries({business_name:'Brand',description:'Books',category_type:'Books',
    delivery_charge:'0',dispatch_window:'1-2-working-days',shop_updated_at:stamp,user_id:'other'})) form.set(key,value);
  assert.match((await saveStorefront({},form)).error,/Refresh/);
  assert.equal(calls.length,0);
  form.set('shop_revision','7');
  assert.match((await saveStorefront({},form)).error,/changed on another device/);
  assert.equal(calls.length,1);
  const [{name,args}]=calls;
  assert.equal(name,'save_shop');
  assert.equal(args.p_revision,7);
  assert.equal(args.p_final,true);
  assert.equal(args.p_updated_at,stamp);
  assert.equal(args.p_fields.user_id,undefined);
});

test('first product guidance requires both authenticated histories to be empty', async () => {
  const {firstProductStatus} = load('lib/lister-onboarding.ts');
  for (const [products, usage, expected] of [[0,0,'first'],[1,0,'returning'],[0,1,'returning'],[null,0,'unknown']]) {
    const client = {from: table => query({count:table === 'products' ? products : usage})};
    assert.equal(await firstProductStatus(client,'owner'), expected);
  }
});

test('a legacy category may be retained only when it belongs to this seller', async () => {
  const {saveStorefront} = load('app/lister/storefront/actions.ts',{
    '@/lib/auth/require-user': {requireRole:async()=>({user:{id:'seller'},supabase:{
      from:()=>query({data:{category_type:'Retired category'}}),
      rpc:async()=>({error:{code:'40001'}}),
    }})},
    'next/cache':{}, 'next/navigation':{}, 'next/headers':{},
  });
  const form = new FormData();
  for (const [key,value] of Object.entries({business_name:'Brand',description:'Books',category_type:'Retired category',
    delivery_charge:'0',dispatch_window:'1-2-working-days',shop_revision:'0',shop_updated_at:''})) form.set(key,value);
  assert.match((await saveStorefront({},form)).error,/changed on another device/);
  form.set('category_type','Another old category');
  assert.match((await saveStorefront({},form)).error,/valid values/);
});
