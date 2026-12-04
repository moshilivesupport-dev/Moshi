create table if not exists public.viral_ai_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  merchant_transaction_id text not null unique,
  provider_transaction_id text,
  notify_token_hash text,
  amount_xof integer not null check (amount_xof > 0),
  currency text not null default 'XOF',
  status text not null default 'pending' check (status in ('pending','accepted','refused')),
  raw_response jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists viral_ai_payments_user_created_idx
  on public.viral_ai_payments(user_id, created_at desc);
alter table public.viral_ai_payments enable row level security;
revoke all on public.viral_ai_payments from anon, authenticated;
grant select, insert, update, delete on public.viral_ai_payments to service_role;
