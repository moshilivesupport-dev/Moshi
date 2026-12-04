-- Viral AI private billing records, audit history, and atomic monthly quota.
create table if not exists public.viral_ai_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'inactive'
    check (status in ('inactive','active','past_due','canceled','expired')),
  price_usd numeric(8,2) not null default 6.00 check (price_usd = 6.00),
  amount_xof integer check (amount_xof is null or amount_xof > 0),
  currency text not null default 'XOF',
  provider text not null default 'cinetpay',
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_payment_reference text,
  provider_transaction_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists viral_ai_subscriptions_status_period_idx
  on public.viral_ai_subscriptions(status, current_period_end);

create table if not exists public.viral_ai_audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audit_type text not null check (audit_type in ('video','account')),
  video_id uuid references public.videos(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending','completed','failed')),
  input_snapshot jsonb not null default '{}'::jsonb,
  result jsonb,
  score smallint check (score is null or score between 0 and 100),
  error_code text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists viral_ai_audits_user_created_idx
  on public.viral_ai_audits(user_id, created_at desc);
create index if not exists viral_ai_audits_video_idx
  on public.viral_ai_audits(video_id) where video_id is not null;

create table if not exists public.viral_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  month_start date not null,
  video_audits integer not null default 0 check (video_audits >= 0),
  account_audits integer not null default 0 check (account_audits >= 0),
  updated_at timestamptz not null default now(),
  primary key(user_id, month_start)
);

alter table public.viral_ai_subscriptions enable row level security;
alter table public.viral_ai_audits enable row level security;
alter table public.viral_ai_usage enable row level security;
revoke all on public.viral_ai_subscriptions from anon, authenticated;
revoke all on public.viral_ai_audits from anon, authenticated;
revoke all on public.viral_ai_usage from anon, authenticated;
grant select, insert, update, delete on public.viral_ai_subscriptions to service_role;
grant select, insert, update, delete on public.viral_ai_audits to service_role;
grant select, insert, update, delete on public.viral_ai_usage to service_role;

create or replace function public.reserve_viral_ai_quota(p_user_id uuid, p_audit_type text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_month date := date_trunc('month', now())::date;
  v_video_count integer;
  v_account_count integer;
begin
  if current_user <> 'service_role' then raise exception 'Not allowed'; end if;
  if p_audit_type not in ('video','account') then raise exception 'Invalid audit type'; end if;
  insert into public.viral_ai_usage(user_id, month_start) values (p_user_id, v_month)
    on conflict (user_id, month_start) do nothing;
  select video_audits, account_audits into v_video_count, v_account_count
    from public.viral_ai_usage where user_id = p_user_id and month_start = v_month for update;
  if p_audit_type = 'video' then
    if v_video_count >= 30 then return false; end if;
    update public.viral_ai_usage set video_audits = video_audits + 1, updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  else
    if v_account_count >= 2 then return false; end if;
    update public.viral_ai_usage set account_audits = account_audits + 1, updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  end if;
  return true;
end; $$;

create or replace function public.release_viral_ai_quota(p_user_id uuid, p_audit_type text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_month date := date_trunc('month', now())::date;
begin
  if current_user <> 'service_role' then raise exception 'Not allowed'; end if;
  if p_audit_type = 'video' then
    update public.viral_ai_usage set video_audits = greatest(0, video_audits - 1), updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  elsif p_audit_type = 'account' then
    update public.viral_ai_usage set account_audits = greatest(0, account_audits - 1), updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  end if;
end; $$;

revoke all on function public.reserve_viral_ai_quota(uuid,text) from public, anon, authenticated;
revoke all on function public.release_viral_ai_quota(uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_viral_ai_quota(uuid,text) to service_role;
grant execute on function public.release_viral_ai_quota(uuid,text) to service_role;
