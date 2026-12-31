import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTypescript } from './helpers/load-typescript.mjs';
import { load, render } from './helpers/render-progress.mjs';

const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
function form(fields) {
  const data = new FormData();
  for (const [key,value] of Object.entries(fields)) data.set(key,value);
  return data;
}
const redirect = url => { throw Error(decodeURIComponent(url)); };
const common = {
  'next/navigation': { redirect }, 'next/cache': { revalidatePath() {} },
  'next/headers': { cookies: async () => ({ set() {} }) },
};

test('two synthetic application sessions through approval fixture, shop, returns, terms and private drafts', async () => {
  const rows = new Map();
  for (const [index,id] of ids.entries()) {
    const other = ids[1-index];
    let approved = false;
    const drafts = [];
    const supabase = {
      from(table) {
        const key = table + id;
        return {
          select() { return this; },
          eq(column, owner) { assert.equal(column,'user_id'); assert.equal(owner,id); return this; },
          insert(row) { assert.equal(row.user_id,id); rows.set(key,row); return this; },
          upsert(row) { return this.insert(row); },
          maybeSingle() { return { data: rows.get(key) ?? null }; },
        };
      },
      rpc(name,args) {
        if (name === 'save_shop') {
          assert.equal(args.p_final,true);
          assert.equal(args.p_revision,0);
          assert.equal(args.p_updated_at,null);
          rows.set('lister_storefronts'+id,{user_id:id,...args.p_fields});
          return { data:1 };
        }
        if (name === 'accept_current_lister_terms') return { data: args.p_version };
        assert.equal(name,'save_product_with_images');
        assert.equal(args.p_values.is_published,false);
        drafts.push(args);
        return {};
      },
    };
    const context = {supabase,user:{id}};
    const deps = {...common,
      '@/lib/auth/require-user': { requireUser: async () => context, requireRole: async role => {
        assert.equal(role,'lister'); if (!approved) throw Error('denied'); return context;
      }},
      '@/lib/supabase/admin': {createAdminClient:()=>supabase},
      '@/lib/lister-applications': {getListerApplication:async()=>({application:null})},
    };
    const { saveReturnsAddress } = loadTypescript('app/lister/returns-address/actions.ts',deps);
    await assert.rejects(saveReturnsAddress(form({destination:'business'})), /denied/);
    const email = 'fixture'+index+'@example.test';
    const shop = {business_name:'Fixture '+index, description:'Sample books', category_type:'Books'};
    const {submitListerApplication} = loadTypescript('app/lister/apply/actions.ts',deps);
    await assert.rejects(submitListerApplication(form({...shop, email, contact_email:email,
      legal_name:'Seller '+index, contact_name:'Test', entity_type:'sole_trader', address_line1:'Business '+index,
      city:'London',postcode:'E1 1AA',country:'GB',acknowledge_lister_terms_process:'on'})), /message=/);
    assert.ok(rows.has('lister_applications'+id));
    approved = true;
    const { saveStorefront } = loadTypescript('app/lister/storefront/actions.ts',deps);
    await assert.rejects(saveStorefront({},form({...shop,onboarding:'1',shop_revision:'0',shop_updated_at:'',delivery_charge:'0',dispatch_window:'1-2-working-days'})),/lister\/onboarding/);
    await assert.rejects(saveReturnsAddress(form({destination:'separate'})),/invalid/);
    const separate = {destination:'separate',line1:'Private '+index,city:'London',postcode:'E1 1AA',country:'GB',user_id:other};
    await assert.rejects(saveReturnsAddress(form(separate)),/saved/);
    const page = load('app/lister/returns-address/page.tsx',deps).default;
    const html = render(await page({searchParams:Promise.resolve({})}));
    assert.ok(html.includes('Private '+index) && !html.includes('Private '+(1-index)));
    if (!index) await assert.rejects(saveReturnsAddress(form({...separate,destination:'business'})),/saved/);
    const {acceptListerTerms} = loadTypescript('app/lister/terms/actions.ts',{...deps, '@/lib/lister-terms-approval': {approvedListerTerms: (version, hash) => version === 'fixture' && hash === 'a'.repeat(64)}});
    await assert.rejects(acceptListerTerms(form({terms_version:'fixture',terms_sha256:'a'.repeat(64),accept_terms:'on'})),/accepted/);
    const {createProduct} = loadTypescript('app/lister/actions.ts',deps);
    const draft = {gallery_present:'1',name:'Book',description:'Test book',category_type:'Books',stock_quantity:'1',price:'5.00',publication_action:'draft'};
    const image = owner => '/api/private-images/product-images-private/'+owner+'/book.png';
    await assert.rejects(createProduct(form({...draft,image_urls:image(other)})),/valid values/);
    await assert.rejects(createProduct(form({...draft,publication_action:'publish'})),/Private drafts only/);
    await assert.rejects(createProduct(form({...draft,image_urls:image(id)})),/Product created/);
    assert.equal(drafts.length,1);
    assert.equal(drafts[0].p_images[0],image(id));
  }
  assert.equal(rows.get('lister_returns_addresses'+ids[0]).line1,null);
  assert.equal(rows.get('lister_returns_addresses'+ids[1]).line1,'Private 1');
});

test('preview route respects simulated Storage denials in both directions and for guests',async()=>{
  for (const viewer of [...ids,null]) {
    const {GET} = loadTypescript('app/api/private-images/[bucket]/[owner]/[filename]/route.ts',{
      'next/server':{NextResponse:Response},
      '@/lib/supabase/server':{createClient:async()=>({storage:{from:()=>({
        download:async path=>path.startsWith(viewer+'/') ? {data:new Blob(['fixture'],{type:'image/png'})} : {error:true},
      })}})},
    });
    for (const owner of ids) for (const bucket of ['product-images-private','lister-logos-private']) {
      const res = await GET(null,{params:{owner,bucket,filename:'fixture.png'}});
      assert.equal(res.status,viewer===owner ? 200 : 404);
      assert.match(res.headers.get('Cache-Control'),/no-store/);
    }
  }
});

test('pilot blocks checkout before external work',async()=>{
  const {startCheckout}=loadTypescript('app/checkout/actions.ts',{...common,
    '@/lib/auth/require-user':{}, '@/lib/supabase/admin':{}, '@/lib/stripe':{},
  });
  await assert.rejects(startCheckout(new FormData()),/Checkout is disabled/);
});

test('approved application prefill keeps welcome and cannot replace a saved shop', async () => {
  let step = 1, shop = null;
  const deps = {
    '@/lib/auth/require-user': {requireRole:async()=>({user:{id:ids[0]},supabase:{
      from:()=>({select(){return this;},eq(){return this;},maybeSingle:()=>({data:shop})}),
    }})},
    'next/headers':{cookies:async()=>({get:()=>({value:step+':later'})})},
    '@/lib/lister-applications':{getListerApplication:async()=>({application:{status:'approved',business_name:'Prefilled',website_or_social:''}})},
    '@/lib/lister-activation':{loadListerActivation:async()=>({identity:{},terms:{state:'waiting'},dispatch:{}})},
    '@/lib/stripe-connect-server':{loadSellerStripeMapping:async()=>null},
    '@/app/lister/storefront/actions':{saveStorefront:async()=>{}},
    '@/components/storefront-form':{StorefrontForm:({storefront})=>storefront.business_name},
    '@/components/draft-form':{ClearDraft:()=>null},
  };
  const page = load('app/lister/onboarding/page.tsx',deps).default;
  assert.match(render(await page()),/Welcome to HolyHub/);
  step = 5;
  assert.match(render(await page()),/Prefilled/);
  shop = {business_name:'Saved'};
  assert.match(render(await page()), /description, category, dispatch timeframe, delivery charge/);
  Object.assign(shop, {description:'Books',category_type:'Books',dispatch_window:'1-2-working-days',delivery_charge:0,delivery_option:'free'});
  assert.match(render(await page()),/Skip Stripe for now/);
  step = 6;
  assert.match(render(await page()),/Prepare your products/);
});

test('pilot checklist counts a private draft and returns choice without Stripe',()=>{
  const {ListerSetupChecklist} = load('components/lister-setup-checklist.tsx');
  const complete = {state:'complete',detail:'Fixture'};
  const html = render(ListerSetupChecklist({
    shop:{business_name:'Shop'},returnsStatus:'saved',products:[{id:'x',review_status:'draft'}],
    activation:{identity:complete,terms:complete,dispatch:complete,ready:true},stripeStatus:'not_started',
  }));
  assert.match(html,/6 of 6 complete/);
  assert.match(html,/Private draft saved/);
  assert.match(html,/href="\/lister\/returns-address"/);
});

test('pilot rejects admin product approval before privileged access',async()=>{
  const {reviewProductListing} = loadTypescript('app/admin/actions.ts',{...common,
    '@/lib/auth/require-user':{requireRole:async()=>({})}, '@/lib/supabase/admin':{},
  });
  await assert.rejects(reviewProductListing(form({decision:'approve'})),/Private drafts only/);
});

test('pilot request for changes uses the session and retains optimistic version checks',async()=>{
  const filters = {};
  const builder = {
    update(values) { assert.equal(values.review_status,'rejected'); assert.equal(values.is_published,false); return this; },
    eq(key,value) { filters[key]=value; return this; },
    select() { return this; },
    maybeSingle() { return {data:{id:'fixture'}}; },
  };
  const {reviewProductListing} = loadTypescript('app/admin/actions.ts',{...common,
    '@/lib/auth/require-user':{requireRole:async role=>{
      assert.equal(role,'admin');
      return {supabase:{from:table=>{assert.equal(table,'products');return builder;}}};
    }},
    '@/lib/supabase/admin':{createAdminClient:()=>assert.fail('privileged access')},
  });
  await assert.rejects(reviewProductListing(form({decision:'reject',product_id:'fixture',product_version:'v1',review_note:'Please clarify'})),/returned for changes/);
  assert.deepEqual(filters,{id:'fixture',review_status:'pending',updated_at:'v1'});
});

test('a refused or uncertain claim prevents the entire Storage removal',async()=>{
  const {discardPilotUploads} = loadTypescript('lib/private-images.ts');
  for (const refusal of [{data:false},{error:true},{data:null}]) {
    const client = {
      rpc:async(name,args)=>args.p_path==='first'?{data:true}:refusal,
      storage:{from:()=>assert.fail('unexpected deletion')},
    };
    assert.equal(await discardPilotUploads(client,'product-images-private',['first','second']),false);
  }
});

test('incomplete saves use the session owner and only editable fields and private photos',async()=>{
  let saved;
  const supabase={from(table){
    assert.equal(table,'product_working_drafts');
    return {insert(row){saved=row;return {select:()=>({single:async()=>({data:{id:'draft'}})})};}};
  }};
  const {createProduct}=loadTypescript('app/lister/actions.ts',{
    ...common,'@/lib/auth/require-user':{requireRole:async()=>({user:{id:ids[0]},supabase})},
  });
  const partial={publication_action:'incomplete',name:'Book',user_id:ids[1],gallery_present:'1',draft_step:'2',accept_terms:'yes'};
  for(const url of ['https://example.invalid/file.jpg','/api/private-images/product-images-private/'+ids[1]+'/photo.png']){
    await assert.rejects(createProduct(form({...partial,image_urls:url})),/private uploads/);
  }
  assert.equal(saved,undefined);
  await assert.rejects(createProduct(form(partial)),/Incomplete draft saved/);
  assert.equal(saved.user_id,ids[0]);
  assert.equal(saved.fields.draft_step,'2');
  assert.equal(saved.fields.price,'');
  assert.equal(saved.fields.accept_terms,undefined);
});
