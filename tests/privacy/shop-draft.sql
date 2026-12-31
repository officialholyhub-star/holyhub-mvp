set fixture.jwt='{}';
set client_min_messages=notice;
-- Add synthetic originals and bring the existing submission ledger to 8 and 0.
insert into storage.objects(bucket_id,name,owner_id)
 select 'lister-logos','original-'||n,case when n<=3 then null else :'a' end
 from generate_series(1,23) n;
insert into listing_usage select :'a',gen_random_uuid() from generate_series(1,7);
create temp table originals as select * from storage.objects;
create temp table balances as table listing_usage;
create temp table products_before as table product_working_drafts;
create temp table stores_before as table lister_storefronts;
create temp table pins_before as table private.pilot_uploads;
\i docs/approval-only-usage.sql
begin;
create temp table simulated_reviews(lister_user_id uuid,id uuid,review_status text);
create trigger record_usage after insert or update on simulated_reviews
 for each row execute function private.record_listing_usage();
insert into simulated_reviews values(:'b',gen_random_uuid(),'pending');
update simulated_reviews set review_status='rejected';
select pg_temp.expect(not exists(select from listing_usage where user_id=:'b'),'pending and rejection free');
update simulated_reviews set review_status='approved';
update simulated_reviews set review_status='approved';
delete from simulated_reviews;
select pg_temp.expect((select count(*)=1 from listing_usage where user_id=:'b'),'first approval only and deletion retains usage');
rollback;
\i docs/shop-draft-review.sql
select pg_temp.expect(not exists(table stores_before except table lister_storefronts)
 and (select shop_revision=0 and step=6 and shop_draft is null from lister_progress),
 'existing shop and progress unchanged');
select pg_temp.expect(not has_column_privilege('authenticated','lister_progress','shop_draft','INSERT,UPDATE')
 and not has_column_privilege('authenticated','lister_progress','shop_revision','INSERT,UPDATE')
 and not has_function_privilege('anon','save_shop(integer,timestamptz,jsonb,boolean,boolean)','execute')
 and not has_function_privilege('service_role','save_shop(integer,timestamptz,jsonb,boolean,boolean)','execute')
 and not pg_has_role('hh_shop_writer','authenticated','MEMBER')
 and not has_schema_privilege('hh_shop_writer','public','CREATE')
 and not has_table_privilege('hh_shop_writer','storage.objects','SELECT')
 and not has_table_privilege('hh_shop_writer','products','UPDATE')
 and (select proowner='hh_shop_writer'::regrole from pg_proc where oid='public.save_shop(integer,timestamptz,jsonb,boolean,boolean)'::regprocedure)
 and not pg_has_role('authenticated','hh_shop_writer','MEMBER')
 and (select not rolcanlogin and not rolbypassrls and not rolsuper from pg_roles where rolname='hh_shop_writer'),
 'restricted RPC, role and draft column privileges');
create function pg_temp.denied(cmd text, codes text[]) returns boolean language plpgsql as $$
begin
 execute cmd;
 return false;
exception when others then
 if sqlstate=any(codes) then return true; end if;
 raise;
end$$;
set role authenticated;
set request.jwt.claim.sub=:'b';
select pg_temp.expect(pg_temp.denied($q$select save_shop(0,null,'{"business_name":"X"}',false,true)$q$,array['42501']),
 'closed gate denies first write');
reset role;
update private.pilot_gate set enabled=true;
set role authenticated;
select pg_temp.expect(not exists(table lister_progress) and not exists(table lister_storefronts)
 and pg_temp.denied($q$update lister_progress set shop_revision=99$q$,array['42501'])
 and pg_temp.denied($q$insert into lister_progress(user_id,step,shop_draft) values(auth.uid(),2,'{}')$q$,array['42501']),
 'foreign records hidden and direct writes rejected');
begin;
select save_shop(0,null,'{"business_name":"Original","website_url":"website"}',false,true);
select save_shop(1,null,'{"description":"Added","website_url":""}',false,true);
select pg_temp.expect((select shop_draft='{"business_name":"Original","description":"Added","website_url":""}'::jsonb from lister_progress),
 'partial updates preserve omitted fields and explicit clears');
rollback;
select pg_temp.expect(save_shop(0,null,'{"business_name":"New"}',false,true)=1,'first draft creates missing progress');
select pg_temp.expect(pg_temp.denied($q$select save_shop(1,null,'{"password":"bad"}',false,true)$q$,array['23514'])
 and pg_temp.denied($q$select save_shop(1,null,'{"unexpected":"bad"}',false,true)$q$,array['23514'])
 and pg_temp.denied($q$select save_shop(1,null,'{"business_name":{"token":"bad"}}',false,true)$q$,array['P0001'])
 and pg_temp.denied($q$select save_shop(1,null,'{"description":"bad"}',true,true)$q$,array['P0001']),
 'sensitive, unknown, nested fields and invalid final rejected');
select pg_temp.expect((select shop_revision=1 and shop_draft->>'business_name'='New' from lister_progress),
 'failed saves leave draft intact');
select '{"business_name":"New","description":"Text","category_type":"Books","delivery_charge":"0","dispatch_window":"1-2-working-days"}' fields \gset
select pg_temp.expect(save_shop(1,null,:'fields',true,true)=2,'first final creates shop');
select pg_temp.expect((select step=3 and shop_draft is null and shop_revision=2 from lister_progress),
 'matching draft cleared and progress advanced');
select updated_at stamp_b from lister_storefronts \gset
set request.jwt.claim.sub=:'a';
select updated_at stamp_a from lister_storefronts \gset
select :'a'||'/tmp-'||gen_random_uuid()||'.png' logo1, :'a'||'/tmp-'||gen_random_uuid()||'.png' logo2 \gset
insert into storage.objects(bucket_id,name,owner_id) values
 ('lister-logos-private',:'logo1',:'a'),('lister-logos-private',:'logo2',:'a');
select jsonb_build_object('logo_url','/api/private-images/lister-logos-private/'||:'logo1') d1,
 jsonb_build_object('logo_url','/api/private-images/lister-logos-private/'||:'logo2') d2 \gset
select pg_temp.expect(save_shop(0,:'stamp_a',:'d1',false,true)=1,'draft reserves own logo');
select pg_temp.expect(not claim_pilot_cleanup('lister-logos-private',:'logo1'),'draft pin blocks cleanup');
set request.jwt.claim.sub=:'b';
select pg_temp.expect(pg_temp.denied(format('select save_shop(2,%L,%L,false,true)',:'stamp_b',:'d1'),array['P0001'])
 and (select count(*)=1 and bool_and(user_id=auth.uid()) from lister_progress),
 'cross-owner draft and logo denied');
update lister_storefronts set business_name='Bypass';
select pg_temp.expect((select business_name='New' from lister_storefronts),'direct final write blocked');
reset role;
update lister_storefronts set website_or_social='unrelated' where user_id=:'a';
set role authenticated;
set request.jwt.claim.sub=:'a';
select pg_temp.expect((select shop_draft=:'d1'::jsonb and shop_revision=1 and shop_base=:'stamp_a' from lister_progress)
 and pg_temp.denied(format('select save_shop(1,%L,%L,true,true)',:'stamp_a',:'fields'),array['40001']),
 'unrelated change retains draft, stale storefront version refused');
select updated_at stamp_a from lister_storefronts \gset
select pg_temp.expect(save_shop(1,:'stamp_a',:'d2',false,true)=2,'replacement logo saved');
select pg_temp.expect(claim_pilot_cleanup('lister-logos-private',:'logo1')
 and not claim_pilot_cleanup('lister-logos-private',:'logo2')
 and not claim_pilot_cleanup('lister-logos-private',:'saved'),'only replaced draft-only pin released');
select pg_temp.expect(pg_temp.denied(format('select save_shop(2,%L,%L,false,true)',:'stamp_a',:'d1'),array['P0001'])
 and pg_temp.denied(format('select save_shop(1,%L,%L,true,true)',:'stamp_a',:'fields'),array['40001']),
 'discarded upload and stale final refused');
select pg_temp.expect(save_shop(2,:'stamp_a',:'fields'::jsonb||:'d2'::jsonb,true,true)=3,'final with matching logo');
select pg_temp.expect(not claim_pilot_cleanup('lister-logos-private',:'logo2')
 and (select step=6 and shop_draft is null and shop_revision=3 from lister_progress)
 and (select website_or_social='unrelated' and logo_url=(:'d2'::jsonb->>'logo_url') from lister_storefronts),
 'saved logo stays protected, unrelated fields and completed step retained');
reset role;
update private.pilot_invitations set revoked_at=now() where user_id=:'a';
set role authenticated;
select pg_temp.expect(not exists(table lister_progress) and
 pg_temp.denied($q$select save_shop(3,null,'{"business_name":"X"}',false,true)$q$,array['42501']),'revocation denies existing session');
reset role;
update private.pilot_invitations set revoked_at=null where user_id=:'a';
-- Exercise post-admission continuity under the same role and RLS predicates.
begin;
update public.profiles set age_18_plus_confirmed_at=null where id=:'a';
set local role authenticated;
select pg_temp.expect(not exists(table lister_progress) and
 pg_temp.denied($q$select save_shop(3,null,'{"business_name":"X"}',false,true)$q$,array['42501']),
 'C13 missing adult declaration denies draft RPC');
rollback;
begin;
update public.profiles set account_status='suspended' where id=:'a';
set local role authenticated;
select pg_temp.expect(not exists(table lister_progress) and
 pg_temp.denied($q$select save_shop(3,null,'{"business_name":"X"}',false,true)$q$,array['42501']),
 'suspended seller denied');
rollback;
begin;
update private.pilot_invitations set expires_at=now()-interval '1 hour' where user_id=:'a';
set local role authenticated;
select pg_temp.expect(not exists(table lister_progress) and
 pg_temp.denied($q$select save_shop(3,null,'{"business_name":"X"}',false,true)$q$,array['42501']),
 'expired invitation denied');
rollback;
begin;
set local role authenticated;
select updated_at actual from lister_storefronts \gset
select pg_temp.expect(save_shop(3,:'actual','{"description":"Keep me"}',false,true)=4,'draft before invalid final');
select pg_temp.expect(pg_temp.denied(format('select save_shop(4,%L,%L,true,true)',:'actual',
  :'fields'::jsonb||'{"dispatch_window":"invalid"}'::jsonb),array['23514'])
 and (select shop_draft->>'description'='Keep me' and shop_revision=4 from lister_progress)
 and (select updated_at=:'actual' from lister_storefronts),
 'failed storefront constraint preserves draft and revision atomically');
rollback;
update private.pilot_gate set enabled=false;
\i docs/pilot-release.sql
begin;
set local role authenticated;
select pg_temp.expect(save_shop(3,:'actual','{"description":"Launch"}',false,true)=4,
 'PR14 admission release retains owner save');
select pg_temp.expect((select step=6 from lister_progress)
 and exists(select from pg_trigger where tgrelid='public.orders'::regclass and tgname='trading_hold')
 and not has_function_privilege('service_role','claim_payment_operation(uuid)','execute'),
 'onboarding and trading hold survive admission release');
rollback;
\i docs/pilot-reclose.sql
set role authenticated;
select pg_temp.expect(not exists(table lister_progress) and
 pg_temp.denied($q$select save_shop(3,null,'{"business_name":"X"}',false,true)$q$,array['42501']),
 'reclose restores denial');
reset role;
update private.pilot_gate set enabled=true;
-- Persist the original inventory in the disposable test DB across sessions.
create table private.fixture_originals as table originals;
create table private.fixture_balances as table balances;
create table private.fixture_products as table products_before;
create table private.fixture_pins as table pins_before;
