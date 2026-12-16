-- A-242: separate Stripe Express onboarding mappings from transfer destinations.
-- Existing seller_payment_accounts rows remain transfer mappings only.
create table public.seller_stripe_connect_accounts (
  seller_user_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_account_id text unique check (stripe_account_id is null or stripe_account_id ~ '^acct_'),
  connect_status text not null default 'incomplete'
    check (connect_status in ('not_started','incomplete','under_review','needs_attention','ready')),
  connect_status_data jsonb not null default '{}'::jsonb,
  connect_status_updated_at timestamptz,
  connect_onboarding_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index seller_stripe_connect_status_idx
  on public.seller_stripe_connect_accounts (connect_status, seller_user_id);

alter table public.seller_stripe_connect_accounts enable row level security;
revoke all on public.seller_stripe_connect_accounts from public, anon, authenticated;
grant select, insert, update on public.seller_stripe_connect_accounts to service_role;

-- Existing verified transfer mappings are preserved, but not treated as
-- Stripe-verified Express onboarding facts until a server refresh confirms them.
insert into public.seller_stripe_connect_accounts (
  seller_user_id,
  stripe_account_id,
  connect_status,
  connect_status_data,
  connect_status_updated_at,
  connect_onboarding_started_at
)
select
  seller_user_id,
  stripe_account_id,
  'needs_attention',
  '{"existing_transfer_mapping":true,"connect_status_requires_refresh":true}'::jsonb,
  verified_at,
  null
from public.seller_payment_accounts
on conflict (seller_user_id) do nothing;
