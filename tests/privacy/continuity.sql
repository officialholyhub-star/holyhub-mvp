update private.pilot_invitations set revoked_at=null,expires_at=now()+interval '1 day';
select pg_temp.expect(not exists(select from listing_usage where product_id=:'pending'),
 'pending and rejected product did not consume a slot on a fresh pilot');
-- Simulate an unrelated, previously approved item. Preserve past usage on deletion.
insert into listing_usage values (:'a',gen_random_uuid());
set local role authenticated;
set local request.jwt.claim.sub=:'a';
insert into lister_progress values(:'a',4) on conflict(user_id) do update set step=excluded.step;
insert into lister_progress values(:'a',6) on conflict(user_id) do update set step=excluded.step,user_id=excluded.user_id;
select :'a'||'/tmp-'||gen_random_uuid()||'.png' partial \gset
insert into storage.objects(bucket_id,name,owner_id) values ('product-images-private',:'partial',:'a');
insert into product_working_drafts(user_id,fields,images)
 values(:'a','{"name":"Partial"}',array['/api/private-images/product-images-private/'||:'partial']) returning id work \gset
update product_working_drafts set fields='{"name":"Revised"}' where id=:'work' and revision=1;
update product_working_drafts set fields='{}' where id=:'work' and revision=1;
select pg_temp.expect(not claim_pilot_cleanup('product-images-private',:'partial')
 and (select fields->>'name'='Revised' and revision=2 from product_working_drafts),'pinned image and stale save refused');
select pg_temp.expect((select count(*)=1 from listing_usage) and not has_table_privilege('authenticated','listing_usage','delete,insert,update'),'only historical approved item counted once');
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not exists(table product_working_drafts) and not exists(table lister_progress)
 and not exists(table listing_usage),'foreign drafts, setup and usage private');
reset role;
-- Model another permissive policy granting reads. The pilot restriction still wins.
savepoint broad_read;
create policy fixture_allow_pictures on storage.objects for select to authenticated using (true);
set local role authenticated;
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not exists(select from storage.objects where owner_id=:'a'),
 'invited seller B cannot see A private objects even with another permissive policy');
set local request.jwt.claim.sub=:'a';
select pg_temp.expect(exists(select from storage.objects where name=:'partial'),
 'invited owner can resume the saved photo');
rollback to broad_read;
update private.pilot_gate set enabled=false;
savepoint usage_fixture;
insert into listing_usage select :'a',gen_random_uuid() from generate_series(1,9);
delete from products where id=:'pending';
select pg_temp.expect((select count(*)=10 from listing_usage where user_id=:'a'),'ten slots survive deletion');
rollback to usage_fixture;
