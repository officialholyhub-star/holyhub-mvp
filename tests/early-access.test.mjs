import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from './helpers/render-progress.mjs';

test('one-item estimates exclude delivery from commission and round processing once', () => {
  const {estimatePence} = load('lib/lister-fees.ts');
  for (const [rate,commission,net] of [[5,125,2312],[10,250,2187]]) {
    const result = estimatePence(2500,350,rate,350);
    assert.equal(result.processing,63);
    assert.equal(result.commission,commission);
    assert.equal(result.afterShipping,net);
    assert.equal(result.proceeds,net+350);
  }
});

test('shop autosave uses the authenticated owner and a draft-only conditional write', async () => {
  let answer = 3;
  const supabase = {rpc: async (name,args) => {
    assert.equal(name,'save_shop');
    assert.equal(args.p_final,false);
    assert.equal(args.p_revision,2);
    assert.equal(args.p_fields.business_name,'Books');
    assert.equal(args.p_fields.user_id,undefined);
    return {data:answer};
  }};
  const {syncShop} = load('app/lister/onboarding/actions.ts',{
    '@/lib/auth/require-user':{requireRole: async role => {
      assert.equal(role,'lister');
      return {user:{id:'owner'},supabase};
    }},
  });
  const data = new FormData();
  assert.equal(await syncShop(data),null);
  for (const [key,value] of Object.entries({shop_revision:'2',shop_updated_at:'',business_name:'Books',user_id:'other'})) data.set(key,value);
  assert.equal((await syncShop(data)).revision,3);
  answer = 4;
  assert.equal(await syncShop(data),null);
});

test('product autosave reuses the returned identity and refuses stale revisions', async () => {
  let revision = 0;
  const db = {
    insert(row){assert.equal(row.user_id,'owner'); assert.equal(row.fields.price,'25'); return this;},
    update(row){assert.equal(row.fields.is_published,undefined);return this;},
    eq(key,value){if(key==='revision') this.expected=value; else assert.equal(value,key==='id'?'draft':'owner');return this;},
    select(){return this;},
    single(){return revision && revision !== this.expected ? {error:true} : {data:{id:'draft',revision:++revision}};}
  };
  const {syncProduct} = load('app/lister/actions.ts',{
    '@/lib/auth/require-user':{requireRole: async () => ({user:{id:'owner'},supabase:{from(name){assert.equal(name,'product_working_drafts');return db;}}})}
  });
  const data = new FormData();
  data.set('price','25');
  data.set('is_published','true');
  const first = await syncProduct(data);
  data.set('working_id',first.id);
  data.set('working_version',String(first.revision));
  assert.equal((await syncProduct(data)).revision,2);
  assert.equal(await syncProduct(data),null);
});
