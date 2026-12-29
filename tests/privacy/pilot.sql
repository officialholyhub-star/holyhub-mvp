-- Only passed to disposable postgres by pilot.sh.
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception 'FAILED %',label; end if;
 raise notice 'PASS %',label;
end $$;
select pg_temp.expect(not has_table_privilege('service_role','lister_returns_addresses','select,insert,update,delete,truncate')
 and not has_table_privilege('anon','lister_returns_addresses','select,insert,update,delete')
 and not has_function_privilege('service_role','claim_pilot_cleanup(text,text)','execute')
 and not has_table_privilege('authenticated','private.pilot_uploads','select,insert,update,delete'),
 'no privileged API grants');
select gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() staff \gset
insert into auth.users select u, u||'@example.invalid','{"age_18_plus_confirmed":true}'::jsonb
 from unnest(array[:'a',:'b',:'staff']::uuid[]) u;
insert into user_roles(user_id,role) values (:'a','lister'),(:'b','lister'),(:'staff','admin');
insert into seller_legal_profiles(user_id,legal_name,entity_type,address_line1,city,postcode,country,contact_email)
 values (:'a','Fixture','sole_trader','Synthetic','Test','AB1','GB','fixture@example.invalid');
insert into lister_storefronts(user_id,business_name,description,category_type) values (:'a','Test','Fixture','Books');
set local role authenticated;
set local request.jwt.claim.sub=:'a';
insert into lister_returns_addresses(user_id,use_business) values(:'a',true)
 on conflict(user_id) do update set use_business=excluded.use_business;
update lister_returns_addresses set use_business=false,line1='Test',city='Fixture',postcode='AB1',country='GB';
select pg_temp.expect((select count(*)=1 from lister_returns_addresses),'owner upsert');
select :'a'||'/tmp-'||gen_random_uuid()||'.png' tmp, :'a'||'/tmp-'||gen_random_uuid()||'.png' saved \gset
insert into storage.objects(bucket_id,name,owner_id) values
 ('product-images-private',:'tmp',:'a'),('product-images-private',:'saved',:'a'),
 ('lister-logos-private',:'saved',:'a'),('product-images-private',:'a'||'/legacy.png',:'a');
insert into products(lister_user_id,name,description,category_type,price,stock_quantity,is_published,image_url)
 values (:'a','Book','Fixture','Books',5,1,false,'/api/private-images/product-images-private/'||:'saved') returning id item \gset
update lister_storefronts set logo_url='/api/private-images/lister-logos-private/'||:'saved';
select pg_temp.expect(not claim_pilot_cleanup('product-images-private',:'saved')
 and not claim_pilot_cleanup('lister-logos-private',:'saved')
 and not claim_pilot_cleanup('product-images-private',:'a'||'/legacy.png'),'saved and legacy paths protected');
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not exists(table lister_returns_addresses) and not claim_pilot_cleanup('product-images-private',:'tmp'),'foreign owner denied');
set local request.jwt.claim.sub=:'a';
select pg_temp.expect(claim_pilot_cleanup('product-images-private',:'tmp'),'discard own temporary file');
delete from storage.objects;
select pg_temp.expect((select count(*)=3 from storage.objects) and not exists(select from storage.objects where name=:'tmp'),'delete limited to claimed upload');
select set_config('fixture.discarded',:'tmp',true);
do $$begin
 begin
  update products set image_url='/api/private-images/product-images-private/'||current_setting('fixture.discarded');
  raise exception 'unexpected save';
 exception when raise_exception then if sqlerrm <> 'Discarded upload cannot be saved' then raise; end if; end;
 begin
  update products set is_published=true;
  raise exception 'unexpected publication';
 exception when raise_exception then if sqlerrm <> 'Pilot publication or privileged product write denied' then raise; end if; end;
end$$;
reset role;
-- Simulate a pre-pilot pending row within this rolled-back fixture only.
alter table products disable trigger pilot_drafts_only;
insert into products(lister_user_id,name,description,category_type,price,stock_quantity,is_published)
 values (:'a','Pending','Fixture','Books',5,1,true) returning id pending \gset
alter table products enable trigger pilot_drafts_only;
set local role authenticated;
set local request.jwt.claim.sub=:'staff';
select pg_temp.expect(not exists(table products),'AAL1 cannot moderate');
set local fixture.jwt='{"aal":"aal2","amr":[{"method":"totp"}]}';
select pg_temp.expect(not exists(table lister_returns_addresses),'MFA admin cannot read returns');
update products set description='Correction' where id=:'item';
update products set review_status='rejected',reviewed_at=now(),review_reason='Fix',is_published=false where id=:'pending';
select pg_temp.expect(exists(select from products where id=:'item' and description='Correction')
 and exists(select from products where id=:'pending' and review_status='rejected' and not is_published),'MFA admin correction and rejection');
do $$begin
 begin
  update products set price=9;
  raise exception 'unexpected price edit';
 exception when raise_exception then if sqlerrm <> 'Only unpublished copy corrections or pending rejection permitted' then raise; end if; end;
end$$;
reset role;
update profiles set account_status='suspended' where id=:'a';
select pg_temp.expect(exists(table lister_returns_addresses),'suspension retains destination');
update profiles set account_status='closed' where id=:'a';
select pg_temp.expect(not exists(table lister_returns_addresses),'closure erases destination');
rollback;
do $$begin
 if to_regclass('public.lister_returns_addresses') is not null or to_regclass('private.pilot_uploads') is not null
 or to_regprocedure('public.claim_pilot_cleanup(text,text)') is not null
 or exists(select from pg_policies where policyname like 'pilot_%')
 or not exists(select from pg_trigger where tgname='products_set_lister_review_status' and (tgtype::int & 20)=20)
 then raise exception 'rollback incomplete'; end if;
 raise notice 'PASS pilot rollback and restored product trigger';
end$$;
