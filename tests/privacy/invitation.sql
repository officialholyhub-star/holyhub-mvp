set local role authenticated;
set local request.jwt.claim.sub=:'a';
select pg_temp.expect(not pilot_invited() and not exists(table profiles)
 and not exists(table storage.objects) and not exists(table lister_returns_addresses),
 'uninvited owner denied across tables and storage');
do $$begin
 begin
  perform private.pilot_request();
  raise exception 'RPC bypass';
 exception when insufficient_privilege then null; end;
 begin
  insert into storage.objects(bucket_id,name,owner_id)
   values('product-images-private',auth.uid()||'/test.png',auth.uid()::text);
  raise exception 'upload bypass';
 exception when insufficient_privilege then null; end;
end$$;
reset role;
insert into private.pilot_invitations(user_id,expires_at)
 values (:'a',now()+interval '1 hour'),(:'b',now()-interval '1 hour');
select pg_temp.expect(not pilot_invited(),'gate initially closed');
update private.pilot_gate set enabled=true;
set local role authenticated;
select private.pilot_request();
select pg_temp.expect(pilot_invited() and exists(table lister_returns_addresses)
 and exists(table storage.objects),'invited owner retains access');
set local request.jwt.claim.sub=:'b';
select pg_temp.expect(not pilot_invited(),'expired invitation denied');
reset role;
update private.pilot_invitations set revoked_at=now() where user_id=:'a';
set local role authenticated;
set local request.jwt.claim.sub=:'a';
select pg_temp.expect(not pilot_invited() and not exists(table storage.objects)
 and not exists(table profiles),'revocation with existing token');
select pg_temp.expect(not has_table_privilege('authenticated','private.pilot_invitations','insert,update,delete')
 and not has_function_privilege('authenticated','cancel_seller_order_with_refund(uuid,text,text)','execute'),
 'cannot self-invite or refund');
reset role;
set local role anon;
select pg_temp.expect(not exists(table storage.objects),'anonymous storage denied');
reset role;

set local role supabase_auth_admin;
select pg_temp.expect(pilot_discard_mail('{}')='{}'::jsonb and
 pilot_block_signup('{}')#>>'{error,http_code}'='403','mail suppressed and registration refused');
reset role;
select pg_temp.expect(not has_function_privilege('service_role','claim_notification_outbox(integer,integer)','execute')
 and not has_function_privilege('service_role','claim_payment_operation(uuid)','execute'),'worker claims disabled');
