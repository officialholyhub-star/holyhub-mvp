-- Review only, after shop-draft-review.sql. Keep public Auth signup disabled.
begin;
set local lock_timeout='5s';
do $$begin
 perform 1 from private.pilot_gate where singleton and not enabled for update;
 if not found then raise exception 'Close pilot first'; end if;
end$$;

alter table private.pilot_invitations add column sessions_after timestamptz;
create table private.pilot_links (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 purpose text not null check (purpose in ('join','reset')),
 recipient text, subject uuid not null,
 expires_at timestamptz not null, member_until timestamptz,
 claimed_at timestamptz, revoked_at timestamptz, completed_at timestamptz,
 check ((purpose='join')=(member_until is not null))
);
create unique index pilot_one_link on private.pilot_links(recipient) where revoked_at is null and completed_at is null;
alter table private.pilot_links enable row level security;
revoke all on private.pilot_links from public,anon,authenticated,service_role;

-- A password change blocks old sessions even if they still hold a JWT.
-- During recovery, infinity locks the account until successful completion.
create or replace function public.pilot_invited() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'is_anonymous','false')='false'
 and exists(select from private.pilot_gate where enabled) and exists (
   select from private.pilot_invitations i join public.profiles p on p.id=i.user_id
   where i.user_id=auth.uid() and p.account_status='active'
     and i.revoked_at is null and i.expires_at>statement_timestamp()
     and (i.sessions_after is null or exists (
       select from auth.sessions s where s.user_id=i.user_id and s.id::text=auth.jwt()->>'session_id'
       and s.created_at>i.sessions_after))
 )
$$;

create function private.pilot_recoverable(target uuid, address text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from auth.users u join public.profiles p on p.id=u.id
   join private.pilot_invitations i on i.user_id=u.id
   where u.id=target and lower(u.email)=address and u.email_confirmed_at is not null
   and not u.is_anonymous and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
   and i.expires_at>now() and i.revoked_at is null and p.account_status='active'
   and not exists(select from public.user_roles r where r.user_id=u.id and r.role::text not in ('customer','lister')))
$$;
revoke all on function private.pilot_recoverable(uuid,text) from public,anon,authenticated,service_role;

-- Operator only. The account UUID is fixed before any Auth API call.
create function private.issue_pilot_link(d text,kind text,address text,until_at timestamptz)
returns void language plpgsql set search_path='' as $$
declare target uuid;
begin
 if address is null or address<>lower(trim(address)) or length(address)>254 or position('@' in address)<2
 then raise exception 'Check address'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(address,42));
 if kind='join' then
   if until_at is null or not isfinite(until_at) or until_at<=now()
      or exists(select from auth.users where lower(email)=address)
   then raise exception 'Check membership or existing account'; end if;
   target:=gen_random_uuid();
 elsif kind='reset' and until_at is null then
   select id into strict target from auth.users where lower(email)=address;
   if not private.pilot_recoverable(target,address) then raise exception 'Recovery denied'; end if;
 else raise exception 'Invalid purpose'; end if;
 if exists(select from private.pilot_links where recipient=address and claimed_at is not null
   and completed_at is null and revoked_at is null) then raise exception 'Review unfinished claim first'; end if;
 update private.pilot_links set revoked_at=now(),recipient=null where recipient=address and revoked_at is null;
 insert into private.pilot_links(digest,purpose,recipient,subject,expires_at,member_until)
 values(d,kind,address,target,least(until_at,now()+case when kind='join' then interval '24 hours' else interval '30 minutes' end),until_at);
end$$;
revoke all on function private.issue_pilot_link(text,text,text,timestamptz) from public,anon,authenticated,service_role;

-- Only the site server may claim. No client-supplied account, membership or role.
create function public.claim_pilot_link(d text, kind text, address text) returns uuid
language plpgsql security definer set search_path='' as $$
declare l private.pilot_links;
begin
 perform 1 from private.pilot_gate where enabled for share;
 if not found then return null; end if;
 select * into l from private.pilot_links where digest=d and purpose=kind and recipient=address
   and revoked_at is null and claimed_at is null for update;
 if not found or l.expires_at<=clock_timestamp() then return null; end if;
 if kind='join' then
   if exists(select from auth.users where lower(email)=address or id=l.subject) then return null; end if;
 else
   if not private.pilot_recoverable(l.subject,address) then return null; end if;
   update private.pilot_invitations set sessions_after='infinity' where user_id=l.subject
     and revoked_at is null and expires_at>clock_timestamp();
   if not found then return null; end if;
 end if;
 update private.pilot_links set claimed_at=clock_timestamp() where digest=d;
 return l.subject;
end$$;

create function public.finish_pilot_link(d text, target uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare l private.pilot_links;
begin
 perform 1 from private.pilot_gate where enabled for share;
 if not found then return false; end if;
 select * into l from private.pilot_links where digest=d and subject=target and claimed_at is not null
   and completed_at is null and revoked_at is null for update;
 if not found or l.expires_at<=clock_timestamp() or l.claimed_at<clock_timestamp()-interval '2 minutes'
 then return false; end if;
 if l.purpose='join' then
   if not exists(select from auth.users u join public.profiles p on p.id=u.id
     where u.id=target and lower(u.email)=l.recipient and u.email_confirmed_at is not null
       and not u.is_anonymous and u.deleted_at is null and u.banned_until is null
       and p.age_18_plus_confirmed_at is not null and p.account_status='active')
   then return false; end if;
   insert into private.pilot_invitations(user_id,expires_at) values(target,l.member_until);
 else
   if not private.pilot_recoverable(target,l.recipient) then return false; end if;
   update private.pilot_invitations set sessions_after=clock_timestamp()
    where user_id=target and sessions_after='infinity' and revoked_at is null and expires_at>clock_timestamp();
   if not found then return false; end if;
 end if;
 update private.pilot_links set completed_at=clock_timestamp(),recipient=null where digest=d;
 return true;
end$$;
revoke all on function public.claim_pilot_link(text,text,text),public.finish_pilot_link(text,uuid) from public,anon,authenticated;
grant execute on function public.claim_pilot_link(text,text,text),public.finish_pilot_link(text,uuid) to service_role;

create or replace function private.pilot_request() returns void language plpgsql
stable security invoker set search_path='' as $$
declare path text:=current_setting('request.path',true);
begin
 if current_user='service_role' and (path not like '/rpc/%' or
   (path in ('/rpc/claim_pilot_link','/rpc/finish_pilot_link') and current_setting('request.method',true)='POST'))
 then return; end if;
 if current_user='authenticated' then
   if public.pilot_invited() then return; end if;
 end if;
 raise insufficient_privilege using message='Invitation required';
end$$;
notify pgrst,'reload schema';
commit;
