select pg_temp.payment_fixture() f \gset
select pg_temp.pay_fixture(:'f') o \gset
select :'f'::jsonb->>'buyer' buyer, :'f'::jsonb->>'seller_a' a, :'f'::jsonb->>'seller_b' b \gset
select gen_random_uuid() stranger \gset
insert into auth.users values (:'stranger','other@example.invalid','{"age_18_plus_confirmed":true}');
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin
 if ok is not true then raise exception 'FAILED %',label; end if;
 raise notice 'PASS %',label;
end $$;
set local role authenticated;
set local request.jwt.claim.sub=:'stranger';
select pg_temp.expect((select count(*)=1 and bool_and(id=auth.uid()) from profiles)
 and not exists(table orders) and not exists(table order_items) and not exists(table seller_orders)
 and not exists(table seller_fulfilment),'unrelated customer');
set local request.jwt.claim.sub=:'a';
insert into storage.objects(bucket_id,name) values
 ('product-images-private',:'a'||'/test.png'),('lister-logos-private',:'a'||'/test.png');
select pg_temp.expect((select count(*)=2 from storage.objects),'owner private logo and product previews');
do $$begin
 insert into storage.objects(bucket_id,name) values ('product-images',auth.uid()||'/legacy.png');
 raise exception 'public upload allowed';
exception when insufficient_privilege then raise notice 'PASS legacy upload denied'; end$$;
select pg_temp.expect(not exists(table orders) and (select count(*)=1 and bool_and(seller_user_id=auth.uid()) from order_items)
 and (select count(*)=1 and bool_and(seller_user_id=auth.uid()) from seller_orders)
 and (select count(*)=1 and bool_and(orders->>'delivery_recipient_name'='Recipient' and
 not orders ?| array['customer_email','total_amount','user_id'] and total_amount=2200) from seller_fulfilment),'seller A share only');
do $$begin
 update public.seller_orders set fulfilment_note='not mine' where seller_user_id<>auth.uid();
 if found then raise exception 'foreign edit allowed'; end if;
 raise notice 'PASS other seller update denied';
end$$;
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not exists(table storage.objects) and not exists(table orders)
 and (select count(*)=1 and bool_and(seller_user_id=auth.uid()) from order_items)
 and (select count(*)=1 and bool_and(seller_user_id=auth.uid()) from seller_orders)
 and (select count(*)=1 and bool_and(total_amount=5000) from seller_fulfilment),'seller B share only and cross-owner previews denied');
reset role;
set local role anon;
select pg_temp.expect(not exists(table storage.objects),'anonymous draft previews denied');
reset role;
-- Local, rolled-back publication of a synthetic product only.
insert into public.lister_terms_versions(version,status,activated_at,content_sha256)
 values('synthetic','active',now(),repeat('a',64));
set local role authenticated;
set local request.jwt.claim.sub=:'a';
select public.accept_current_lister_terms('synthetic',repeat('a',64),'lister_portal');
reset role;
insert into public.products(lister_user_id,name,description,category_type,price,stock_quantity,is_published,image_url)
 values(:'a','Test image','Fixture','Books',10,1,true,'/api/private-images/product-images-private/'||:'a'||'/test.png') returning id product_id \gset
update public.products set review_status='approved',reviewed_at=now() where id=:'product_id';
set local role anon;
select pg_temp.expect((select count(*)=1 and bool_and(bucket_id='product-images-private') from storage.objects),'only approved product preview available publicly');
reset role;
update public.products set is_published=false where id=:'product_id';
set local role anon;
select pg_temp.expect(not exists(table storage.objects),'unpublished image no longer readable');
reset role;
set local role authenticated;
set local request.jwt.claim.sub=:'buyer';
select pg_temp.expect((select count(*)=1 from orders) and (select count(*)=2 from order_items),'buyer sees both shares');
select public.request_account_closure() ticket \gset
select pg_temp.expect(public.request_account_closure()=:'ticket','idempotent closure request');
reset role;
select private.close_reviewed_account(:'ticket','test-1');
set local role authenticated;
select pg_temp.expect(not exists(table profiles) and not exists(table orders) and not exists(table order_items)
 and not exists(table seller_orders) and not exists(table checkout_sessions) and not exists(table user_roles),'unchanged buyer claim denied');
do $$begin
 perform public.request_account_closure();
 raise exception 'closed account RPC allowed';
exception when insufficient_privilege then raise notice 'PASS closed RPC denied'; end$$;
reset role;
do $$begin
 perform private.minimize_closed_buyer((select id from private.closure_requests),'accounting',current_date+1);
 raise exception 'open order was erased';
exception when raise_exception then if sqlerrm <> 'Outstanding fulfilment, payment or notification' then raise; end if;
 raise notice 'PASS open order hold'; end$$;
update public.seller_orders set fulfilment_status='delivered',delivered_at=now();
do $$begin
 perform private.minimize_closed_buyer((select id from private.closure_requests),null,null);
 raise exception 'unjustified retention allowed';
exception when raise_exception then if sqlerrm <> 'Justify financial retention and set review date' then raise; end if;
 raise notice 'PASS missing retention justification rejected'; end$$;
select private.minimize_closed_buyer(:'ticket','accounting',current_date+1);
delete from auth.users where id=:'buyer';
select pg_temp.expect(not exists(select from profiles where id=:'buyer')
 and exists(select from private.closure_requests where subject is null and auth_removed_at is not null and retention_reason='accounting')
 and (select count(*)=2 from private.retained_transactions)
 and exists(select from orders where user_id is null and total_amount=7200 and customer_email is null and delivery_address_line1 is null)
 and exists(select from checkout_sessions where user_id is null and customer_email is null and delivery_address is null)
 and exists(select from notification_outbox where recipient_email is null and payload='{}' and state='blocked')
 and (select count(*)=2 from seller_orders),'buyer detached, profile erased, ledger retained and outbox redacted');
set local role authenticated;
set local request.jwt.claim.sub=:'a';
select pg_temp.expect((select count(*)=1 and bool_and(orders is null) from seller_fulfilment),'delivered address withheld');
reset role;
update profiles set account_status='closed' where id=:'a';
set local role authenticated;
select pg_temp.expect(not exists(table seller_fulfilment) and not exists(table seller_orders)
 and not exists(table order_items) and not exists(table storage.objects)
 and not private.has_role('lister'),'closed seller session denied');

do $$begin
 update public.seller_orders set fulfilment_note='closed';
 if found then raise exception 'closed seller write allowed'; end if;
 raise notice 'PASS closed seller write denied';
end$$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub=:'stranger';
select public.request_account_closure() simple_ticket \gset
reset role;
select private.close_reviewed_account(:'simple_ticket','test-2');
select private.minimize_closed_buyer(:'simple_ticket',null,null);
delete from auth.users where id=:'stranger';
select pg_temp.expect(not exists(select from profiles where id=:'stranger') and
 exists(select from private.closure_requests where id=:'simple_ticket' and subject is null
 and retention_reason is null and auth_removed_at is not null),'ordinary account erased without financial hold');
