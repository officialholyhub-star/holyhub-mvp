-- Synthetic, inside the network-disabled disposable cluster.
reset role;
alter table auth.users add column email_confirmed_at timestamptz default now(),
 add column is_anonymous boolean default false, add column deleted_at timestamptz, add column banned_until timestamptz;
create table auth.sessions (user_id uuid,id uuid primary key,created_at timestamptz);
update private.pilot_gate set enabled=false;
\i docs/pilot-registration.sql
select pg_temp.expect(not has_function_privilege('authenticated','claim_pilot_link(text,text,text)','execute')
 and not has_function_privilege('anon','finish_pilot_link(text,uuid)','execute')
 and not has_function_privilege('service_role','private.issue_pilot_link(text,text,text,timestamptz)','execute')
 and not has_table_privilege('service_role','private.pilot_links','select,insert,update,delete'),
 'no self issue, table access or public redemption RPC');
select private.issue_pilot_link(repeat('1',64),'join','one@example.invalid',now()+interval '3 days');
select pg_temp.expect(claim_pilot_link(repeat('1',64),'join','one@example.invalid') is null,'closed admission refuses claim');
update private.pilot_gate set enabled=true;
select private.issue_pilot_link(repeat('2',64),'join','one@example.invalid',now()+interval '3 days');
select private.issue_pilot_link(repeat('3',64),'join','two@example.invalid',now()+interval '3 days');
update private.pilot_links set expires_at=now()-interval '1 minute' where digest=repeat('3',64);
select pg_temp.expect(claim_pilot_link(repeat('1',64),'join','one@example.invalid') is null
 and claim_pilot_link(repeat('3',64),'join','two@example.invalid') is null
 and claim_pilot_link(repeat('2',64),'reset','one@example.invalid') is null
 and claim_pilot_link(repeat('2',64),'join','two@example.invalid') is null,'withdrawn, expired, wrong purpose and wrong address denied');
select private.issue_pilot_link(repeat('4',64),'join','two@example.invalid',now()+interval '3 days');
set role service_role;
set request.method='POST';
set request.path='/rpc/claim_pilot_link';
select private.pilot_request();
select claim_pilot_link(repeat('2',64),'join','one@example.invalid') as first_id \gset
select claim_pilot_link(repeat('4',64),'join','two@example.invalid') as second_id \gset
select pg_temp.expect(claim_pilot_link(repeat('2',64),'join','one@example.invalid') is null,'claim cannot be replayed');
set request.path='/rpc/finish_pilot_link';
select private.pilot_request();
select pg_temp.expect(not finish_pilot_link(repeat('2',64),:'first_id'),'no account yet');
set request.path='/rpc/claim_payment_operation';
do $$begin
 perform private.pilot_request(); raise exception 'Unexpected RPC access';
exception when insufficient_privilege then null; end$$;
reset role;
insert into auth.users(id,email,raw_user_meta_data) values
 (:'first_id','one@example.invalid','{"age_18_plus_confirmed":true}'),
 (:'second_id','two@example.invalid','{"age_18_plus_confirmed":true}');
select pg_temp.expect(not finish_pilot_link(repeat('2',64),:'second_id'),'cannot swap accounts');
select pg_temp.expect(finish_pilot_link(repeat('2',64),:'first_id') and finish_pilot_link(repeat('4',64),:'second_id'),'two new members');
select pg_temp.expect(not finish_pilot_link(repeat('2',64),:'first_id')
 and not exists(select from private.pilot_links where recipient is not null and completed_at is not null)
 and not exists(select from user_roles where user_id in (:'first_id',:'second_id') and role<>'customer'),
 'completed links minimized and never grant lister or admin');
do $$begin
 perform private.issue_pilot_link(repeat('9',64),'join','one@example.invalid',now()+interval '1 day');
 raise exception 'Unexpected duplicate';
exception when raise_exception then if sqlerrm<>'Check membership or existing account' then raise; end if; end$$;
-- Separate operator approval for two synthetic listers only.
insert into user_roles(user_id,role) values (:'first_id','lister'),(:'second_id','lister');
set role authenticated;
set request.jwt.claim.sub=:'first_id';
select pg_temp.expect(pilot_invited() and not exists(select from listing_usage),'new lister starts without deductions');
reset role;
select private.issue_pilot_link(repeat('5',64),'reset','one@example.invalid',null);
select pg_temp.expect(claim_pilot_link(repeat('5',64),'reset','one@example.invalid')=:'first_id','recovery bound to original account');
set role authenticated;
select pg_temp.expect(not pilot_invited(),'interrupted reset locks member');
reset role;
select pg_temp.expect(finish_pilot_link(repeat('5',64),:'first_id'),'recovery finished');
select gen_random_uuid() old_id,gen_random_uuid() fresh_id \gset
insert into auth.sessions values(:'first_id',:'old_id',now()-interval '1 hour'),(:'first_id',:'fresh_id',clock_timestamp()+interval '1 second');
select set_config('fixture.jwt',json_build_object('session_id',:'old_id')::text,false);
set role authenticated;
select pg_temp.expect(not pilot_invited(),'old session denied after reset');
select set_config('fixture.jwt',json_build_object('session_id',:'fresh_id')::text,false);
select pg_temp.expect(pilot_invited(),'new sign-in restores access');
reset role;
select private.issue_pilot_link(repeat('6',64),'reset','one@example.invalid',null);
update private.pilot_invitations set revoked_at=now() where user_id=:'first_id';
select pg_temp.expect(claim_pilot_link(repeat('6',64),'reset','one@example.invalid') is null,'revoked membership denies reset');
select private.issue_pilot_link(repeat('7',64),'reset','two@example.invalid',null);
insert into user_roles(user_id,role) values(:'second_id','admin');
select pg_temp.expect(claim_pilot_link(repeat('7',64),'reset','two@example.invalid') is null,'privileged account cannot reset here');
set fixture.jwt='{}';
reset request.path;
reset request.method;
