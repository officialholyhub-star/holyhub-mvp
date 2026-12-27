begin;
-- No public write grants. Requests are self-bound; review is a separate operator step.
create table private.closure_requests (
 id uuid primary key default gen_random_uuid(),
 subject uuid unique,
 requested_at timestamptz not null default now(),
 closed_at timestamptz,
 erase_due_at timestamp generated always as (closed_at at time zone 'UTC' + interval '30 days') stored,
 minimized_at timestamptz,
 auth_removed_at timestamptz,
 retention_reason text,
 review_on date,
 reviewed_by text,
 check ((retention_reason is null) = (review_on is null))
);
revoke all on private.closure_requests from public,anon,authenticated,service_role;

-- Retain only transaction references so the next review can find the
-- affected financial rows after the subject identifier is cleared.
create table private.retained_transactions (
 ticket uuid not null references private.closure_requests(id),
 kind text not null check (kind in ('order','checkout')),
 reference uuid not null,
 primary key(ticket,kind,reference)
);
revoke all on private.retained_transactions from public,anon,authenticated,service_role;

create function public.request_account_closure() returns uuid
language plpgsql security definer set search_path='' as $$
declare ticket uuid;
begin
 perform from public.profiles where id=auth.uid() and account_status='active' for update;
 if not found then raise exception 'Active account required' using errcode='42501'; end if;
 insert into private.closure_requests(subject) values(auth.uid())
 on conflict(subject) do update set subject=excluded.subject returning id into ticket;
 return ticket;
end $$;
revoke all on function public.request_account_closure() from public,anon,service_role;
grant execute on function public.request_account_closure() to authenticated;

-- The operator must verify identity and external obligations first. Record a
-- non-PII case reference, not correspondence, identity documents or free text.
create function private.close_reviewed_account(ticket uuid, case_ref text)
returns void language plpgsql set search_path='' as $$
declare u uuid;
begin
 if case_ref is null or case_ref !~ '^[A-Za-z0-9_-]{3,64}$' then raise exception 'Case reference required'; end if;
 select subject into strict u from private.closure_requests where id=ticket and closed_at is null for update;
 perform from public.profiles where id=u and account_status='active' for update;
 if not found or exists(select from public.user_roles where user_id=u and role='admin')
 or exists(select from public.seller_orders where seller_user_id=u and fulfilment_status not in ('delivered','cancelled'))
 or exists(select from public.seller_debts where seller_user_id=u and recovery_status<>'resolved')
 or exists(select from public.seller_allocations a join public.payment_operations op on op.allocation_id=a.id
 where a.seller_user_id=u and op.status<>'succeeded')
 or exists(select from public.products where lister_user_id=u and is_published)
 then raise exception 'Resolve seller obligations, listings or privileged access first'; end if;
 update public.profiles set account_status='closed',full_name=null,updated_at=now() where id=u;
 delete from public.favourites where user_id=u;
 if to_regclass('public.church_profiles') is not null then
  execute 'delete from public.church_profiles where owner_user_id=$1' using u;
 end if;
 delete from public.ni_shipping_interest where user_id=u;
 update private.closure_requests set closed_at=now(),reviewed_by=session_user||'/'||case_ref where id=ticket;
end $$;
revoke all on function private.close_reviewed_account(uuid,text) from public,anon,authenticated,service_role;

-- Detach buyer identity without cascading financial rows. Ordinary checkout
-- writers still cannot replace or clear the original address.
alter table public.checkout_sessions alter column user_id drop not null;
alter table public.orders alter column user_id drop not null;
create or replace function private.c12_guard_checkout_address() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' and (new.user_id is null or private.c12_delivery_address_valid(new.delivery_address) is not true
    or not exists(select from public.profiles where id=new.user_id and account_status='active' for share)) then
  raise exception 'Active buyer and supported delivery address required';
 end if;
 if tg_op='UPDATE' and (new.delivery_address,new.user_id,new.stripe_checkout_session_id)
 is distinct from (old.delivery_address,old.user_id,old.stripe_checkout_session_id) then
  if current_user <> 'postgres' or new.delivery_address is not null or new.user_id is not null
   or new.stripe_checkout_session_id is distinct from old.stripe_checkout_session_id
   or not exists(select from private.closure_requests where subject=old.user_id and closed_at is not null)
  then raise exception 'Checkout delivery address and owner are immutable.'; end if;
 end if;
 return new;
end $$;

create function private.minimize_closed_buyer(ticket uuid, reason text, next_review date)
returns void language plpgsql set search_path='' as $$
declare u uuid;
begin
 select subject into strict u from private.closure_requests where id=ticket and closed_at is not null
 and minimized_at is null for update;
 perform from public.profiles where id=u and account_status='closed' for update;
 if not found then raise exception 'Account must be closed'; end if;
 perform from public.checkout_sessions where user_id=u for update;
 perform from public.orders where user_id=u for update;
 perform from public.seller_orders where order_id in (select id from public.orders where user_id=u) for update;
 perform from public.notification_outbox where order_id in (select id from public.orders where user_id=u) for update;
 if exists(select from public.checkout_sessions where user_id=u and status='pending')
 or exists(select from public.orders o join public.seller_orders s on s.order_id=o.id
 where o.user_id=u and s.fulfilment_status not in ('cancelled','delivered'))
 or exists(select from public.orders o join public.notification_outbox n on n.order_id=o.id
 where o.user_id=u and n.state='processing')
 or exists(select from public.orders o join public.seller_allocations a on a.order_id=o.id
 join public.payment_operations op on op.allocation_id=a.id where o.user_id=u and op.status<>'succeeded')
 then raise exception 'Outstanding fulfilment, payment or notification'; end if;
 if exists(select from public.checkout_sessions where user_id=u) or exists(select from public.orders where user_id=u) then
  if reason is null or reason not in ('accounting','refund','contract','legal_hold')
    or next_review is null or next_review<=current_date then raise exception 'Justify financial retention and set review date'; end if;
 else reason:=null; next_review:=null; end if;
 insert into private.retained_transactions
 select ticket,'order',id from public.orders where user_id=u
 union all select ticket,'checkout',id from public.checkout_sessions where user_id=u;
 update public.notification_outbox set recipient_email=null,payload='{}',state='blocked',
 block_reason='account_closed',next_attempt_at=null,provider_message_id=null
 where order_id in (select id from public.orders where user_id=u);
 update public.seller_orders set tracking_number=null,tracking_url=null,fulfilment_note=null
 where order_id in (select id from public.orders where user_id=u);
 update public.orders set user_id=null,customer_email=null,delivery_recipient_name=null,
 delivery_address_line1=null,delivery_address_line2=null,delivery_city=null,delivery_postcode=null,delivery_country=null
 where user_id=u;
 update public.checkout_sessions set user_id=null,customer_email=null,delivery_address=null where user_id=u;
 update private.closure_requests set minimized_at=now(),retention_reason=reason,review_on=next_review where id=ticket;
end $$;
revoke all on function private.minimize_closed_buyer(uuid,text,date) from public,anon,authenticated,service_role;

-- Auth Admin removal cascades to profiles. Reject premature deletion of
-- financial history and keep seller evidence in a separate manual review.
create function private.guard_profile_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.orders where user_id=old.id)
 or exists(select from public.checkout_sessions where user_id=old.id)
 or exists(select from private.closure_requests where subject=old.id and minimized_at is null)
 or exists(select from public.user_roles where user_id=old.id and role<>'customer')
 or exists(select from public.lister_applications where user_id=old.id)
 then raise exception 'Review retention before identity deletion'; end if;
 update private.closure_requests set auth_removed_at=now(),subject=null where subject=old.id;
 return old;
end $$;
revoke all on function private.guard_profile_removal() from public;
create trigger hh_guard_profile_removal before delete on public.profiles
 for each row execute function private.guard_profile_removal();
commit;
