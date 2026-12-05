-- Moshi gift artwork metadata and secure Mobile Money coin top-ups.
-- Additive migration: preserves gift IDs, prices, active state, existing send RPCs and donor ledgers.

alter table public.gifts
  add column if not exists icon_url text,
  add column if not exists animation_url text,
  add column if not exists animation_type text not null default 'none',
  add column if not exists coin_tier text;

update public.gifts
set
  icon_url = '/api/gifts/icons/' || id::text,
  coin_tier = case
    when price between 10 and 100 then 'populaire'
    when price between 200 and 1000 then 'premium'
    when price >= 2000 then 'elite'
    else 'elite'
  end,
  animation_type = case
    when price between 10 and 100 then 'banner'
    when price between 200 and 1000 then 'overlay'
    when price >= 2000 then 'fullscreen'
    else 'none'
  end,
  animation_duration_ms = case
    when price between 10 and 100 then 3000
    when price between 200 and 1000 then 2600
    when price >= 2000 then 6000
    else coalesce(animation_duration_ms, 3000)
  end
where is_active = true;

alter table public.gifts drop constraint if exists gifts_animation_type_check;
alter table public.gifts add constraint gifts_animation_type_check
  check (animation_type in ('none','banner','overlay','fullscreen'));

alter table public.gifts drop constraint if exists gifts_coin_tier_check;
alter table public.gifts add constraint gifts_coin_tier_check
  check (coin_tier is null or coin_tier in ('populaire','premium','elite'));

create table if not exists public.coin_topups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pack_id uuid not null references public.coin_packs(id),
  coins bigint not null check (coins > 0),
  bonus bigint not null default 0 check (bonus >= 0),
  amount_xof bigint not null check (amount_xof >= 750),
  currency text not null default 'XOF' check (currency = 'XOF'),
  status text not null default 'pending' check (status in ('pending','paid','failed','expired')),
  payment_method text,
  merchant_transaction_id text not null unique,
  provider_transaction_id text unique,
  notify_token_hash text,
  payment_url text,
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists coin_topups_user_created_idx
  on public.coin_topups(user_id, created_at desc);
create index if not exists coin_topups_pending_idx
  on public.coin_topups(user_id, status) where status='pending';
create unique index if not exists coin_topups_one_pending_per_user
  on public.coin_topups(user_id) where status='pending';

alter table public.coin_topups enable row level security;
drop policy if exists "Users read own coin topups" on public.coin_topups;
create policy "Users read own coin topups" on public.coin_topups
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on table public.coin_topups from anon, authenticated;
grant select on table public.coin_topups to authenticated;
grant all on table public.coin_topups to service_role;

create or replace function public.confirm_coin_topup(
  p_merchant_transaction_id text,
  p_provider_transaction_id text,
  p_paid_amount_xof bigint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  topup public.coin_topups%rowtype;
begin
  select * into topup
  from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id
  for update;

  if not found then return false; end if;
  if topup.status = 'paid' then return true; end if;
  if topup.status <> 'pending' or topup.expires_at < now() then return false; end if;
  if p_paid_amount_xof is distinct from topup.amount_xof then
    raise exception 'Montant CinetPay différent du montant attendu.';
  end if;
  if topup.provider_transaction_id is not null
     and topup.provider_transaction_id <> p_provider_transaction_id then
    raise exception 'Identifiant de transaction CinetPay incohérent.';
  end if;

  update public.coin_topups
  set status = 'paid',
      provider_transaction_id = p_provider_transaction_id,
      payment_method = 'CinetPay Mobile Money',
      confirmed_at = now(),
      updated_at = now()
  where id = topup.id;

  insert into public.wallets (user_id, coins_balance, currency)
  values (topup.user_id, topup.coins + topup.bonus, 'XOF')
  on conflict (user_id) do update
    set coins_balance = public.wallets.coins_balance + excluded.coins_balance,
        updated_at = now();

  return true;
end;
$$;

revoke all on function public.confirm_coin_topup(text,text,bigint)
  from public, anon, authenticated;
grant execute on function public.confirm_coin_topup(text,text,bigint)
  to service_role;
