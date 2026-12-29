set local role authenticated;
set local request.jwt.claim.sub=:'a';
select pg_temp.expect((select step=6 from lister_progress) and exists(table product_working_drafts)
 and exists(table lister_returns_addresses) and exists(table storage.objects),'release preserves owner data');
select public.finish_working_draft(:'work',2,'{"name":"Finished","description":"Book","category_type":"Books","price":4,"stock_quantity":1,"is_published":false}',
 array['/api/private-images/product-images-private/'||:'partial'],'{}','{}') finished \gset
select pg_temp.expect(not exists(table product_working_drafts) and exists(select from products where id=:'finished' and image_url like '%/'||:'partial')
 and (select count(*)=1 from listing_usage),'convert once with same photo and no slot');
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not exists(table lister_progress) and not exists(table lister_returns_addresses)
 and not exists(table storage.objects) and not exists(table listing_usage),'release retains owner privacy');
reset role;
do $$begin
 begin
  delete from orders where false;
  raise exception 'Trading hold missing';
 exception when raise_exception then if sqlerrm <> 'Trading disabled' then raise; end if; end;
end$$;
update profiles set account_status='suspended' where id=:'a';
set local role authenticated;
set local request.jwt.claim.sub=:'a';
select pg_temp.expect(not private.account_active() and not exists(table lister_progress),'suspension persists after release');
reset role;
