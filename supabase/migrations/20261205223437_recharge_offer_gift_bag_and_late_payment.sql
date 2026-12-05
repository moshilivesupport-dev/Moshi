-- Bootstrap the original Mobile Money top-up ledger as part of this ordered migration.
-- The earlier draft lived in an out-of-order filename; keep this migration self-contained.
alter table public.gifts
  add column if not exists icon_url text,
  add column if not exists animation_url text,
  add column if not exists animation_type text not null default 'none',
  add column if not exists coin_tier text;

update public.gifts
set
  icon_url = coalesce(icon_url, '/api/gifts/icons/' || id::text),
  coin_tier = coalesce(coin_tier, case
    when price between 10 and 100 then 'populaire'
    when price between 200 and 1000 then 'premium'
    else 'elite'
  end),
  animation_type = case
    when animation_type <> 'none' then animation_type
    when price between 10 and 100 then 'banner'
    when price between 200 and 1000 then 'overlay'
    when price >= 2000 then 'fullscreen'
    else 'none'
  end;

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
  status text not null default 'pending' check (status in ('pending','paid','failed','expired','cancelled')),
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
create index if not exists coin_topups_user_created_idx on public.coin_topups(user_id,created_at desc);
create index if not exists coin_topups_pending_idx on public.coin_topups(user_id,status) where status='pending';
create unique index if not exists coin_topups_one_pending_per_user on public.coin_topups(user_id) where status='pending';
alter table public.coin_topups enable row level security;
drop policy if exists "Users read own coin topups" on public.coin_topups;
create policy "Users read own coin topups" on public.coin_topups
  for select to authenticated using ((select auth.uid())=user_id);
revoke all on table public.coin_topups from anon,authenticated;
grant select on table public.coin_topups to authenticated;
grant all on table public.coin_topups to service_role;

-- Promotional gifts are free: zero-price ledger rows must be allowed.
alter table public.live_gifts drop constraint if exists live_gifts_unit_price_check;
alter table public.live_gifts drop constraint if exists live_gifts_total_price_check;
alter table public.live_gifts add constraint live_gifts_unit_price_check check (unit_price >= 0);
alter table public.live_gifts add constraint live_gifts_total_price_check check (total_price >= 0);

-- First recharge offer, secure reward bag and late CinetPay settlement.
-- Existing packs, wallet balance and gift sending logic remain intact.

create table if not exists public.recharge_offers (
  id boolean primary key default true check (id),
  is_active boolean not null default true,
  bonus_percent numeric(5,2) not null default 20 check (bonus_percent between 0 and 500),
  gift_ids uuid[] not null default '{}',
  gift_count integer not null default 3 check (gift_count between 0 and 10),
  gift_release_hours integer not null default 24 check (gift_release_hours between 1 and 168),
  gift_validity_days integer not null default 7 check (gift_validity_days between 1 and 90),
  duration_days integer not null default 7 check (duration_days between 1 and 30),
  updated_at timestamptz not null default now()
);
insert into public.recharge_offers(id,is_active,bonus_percent,gift_ids,gift_count)
select true,true,20,
       coalesce(array_agg(g.id order by g.sort_order,g.price) filter (where g.id is not null), '{}'),
       3
from (select id,sort_order,price from public.gifts where is_active order by sort_order,price limit 3) g
on conflict (id) do nothing;

alter table public.coin_topups
  add column if not exists offer_bonus bigint not null default 0,
  add column if not exists is_first_topup boolean not null default false,
  add column if not exists operator text,
  add column if not exists country_code text not null default 'TG',
  add column if not exists cancelled_at timestamptz;
alter table public.coin_topups drop constraint if exists coin_topups_status_check;
alter table public.coin_topups add constraint coin_topups_status_check
  check (status in ('pending','paid','failed','expired','cancelled'));

create table if not exists public.recharge_offer_claims (
  user_id uuid primary key references auth.users(id) on delete cascade,
  topup_id uuid not null unique references public.coin_topups(id) on delete cascade,
  claimed_at timestamptz not null default now()
);
create table if not exists public.gift_bag (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  gift_id uuid not null references public.gifts(id),
  source_topup_id uuid not null references public.coin_topups(id) on delete cascade,
  reward_index integer not null,
  unlock_at timestamptz not null default now(),
  expires_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique(source_topup_id,reward_index)
);
create index if not exists gift_bag_user_active_idx on public.gift_bag(user_id,unlock_at,expires_at) where sent_at is null;
alter table public.recharge_offers enable row level security;
alter table public.recharge_offer_claims enable row level security;
alter table public.gift_bag enable row level security;
drop policy if exists "Recharge offers readable" on public.recharge_offers;
create policy "Recharge offers readable" on public.recharge_offers for select to authenticated using (true);
drop policy if exists "Users read own recharge claims" on public.recharge_offer_claims;
create policy "Users read own recharge claims" on public.recharge_offer_claims for select to authenticated using ((select auth.uid())=user_id);
drop policy if exists "Users read own gift bag" on public.gift_bag;
create policy "Users read own gift bag" on public.gift_bag for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.recharge_offers, public.recharge_offer_claims, public.gift_bag from anon,authenticated;
grant select on public.recharge_offers, public.recharge_offer_claims, public.gift_bag to authenticated;
grant all on public.recharge_offers, public.recharge_offer_claims, public.gift_bag to service_role;

create table if not exists public.coin_topup_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topup_id uuid references public.coin_topups(id) on delete set null,
  action text not null check (action in ('created','resumed','provider_init_failed','cancelled','status_check','webhook_success','webhook_failure','rate_limited')),
  ip_hash text,
  user_agent text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.coin_topup_attempts enable row level security;
revoke all on public.coin_topup_attempts from anon,authenticated;
grant all on public.coin_topup_attempts to service_role;
create index if not exists coin_topup_attempts_user_time_idx on public.coin_topup_attempts(user_id,created_at desc);

create or replace function public.confirm_coin_topup(
  p_merchant_transaction_id text,
  p_provider_transaction_id text,
  p_paid_amount_xof bigint
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_topup public.coin_topups%rowtype;
  v_offer public.recharge_offers%rowtype;
  v_gift_id uuid;
  v_index integer := 0;
begin
  select * into v_topup from public.coin_topups
  where merchant_transaction_id=p_merchant_transaction_id for update;
  if not found then return false; end if;
  if v_topup.status='paid' then return true; end if;
  if p_paid_amount_xof is distinct from v_topup.amount_xof then
    raise exception 'Montant CinetPay différent du montant attendu.';
  end if;
  if v_topup.provider_transaction_id is not null
     and v_topup.provider_transaction_id <> p_provider_transaction_id then
    raise exception 'Identifiant de transaction CinetPay incohérent.';
  end if;
  if exists(select 1 from public.coin_topups t where t.provider_transaction_id=p_provider_transaction_id and t.id<>v_topup.id and t.status='paid') then
    raise exception 'Cette transaction fournisseur a déjà été utilisée.';
  end if;

  insert into public.wallets(user_id,coins_balance,currency)
  values(v_topup.user_id,v_topup.coins+v_topup.bonus+v_topup.offer_bonus,'XOF')
  on conflict(user_id) do update
    set coins_balance=public.wallets.coins_balance+excluded.coins_balance,updated_at=now();

  update public.coin_topups set status='paid',provider_transaction_id=p_provider_transaction_id,
    payment_method=coalesce(payment_method,'CinetPay Mobile Money'),
    confirmed_at=now(),updated_at=now()
  where id=v_topup.id;

  insert into public.wallet_transactions(
    wallet_id,user_id,type,amount,currency,status,reference,description,metadata
  ) values (
    v_wallet.id,v_topup.user_id,'coin_topup',v_topup.amount_xof,'XOF','completed',
    'coin-topup:' || v_topup.id::text,
    'Recharge de coins Moshi',
    jsonb_build_object(
      'coins',v_topup.coins,'pack_bonus',v_topup.bonus,'offer_bonus',v_topup.offer_bonus,
      'operator',v_topup.operator,'merchant_transaction_id',v_topup.merchant_transaction_id,
      'provider_transaction_id',p_provider_transaction_id
    )
  );

  if v_topup.is_first_topup then
    insert into public.recharge_offer_claims(user_id,topup_id) values(v_topup.user_id,v_topup.id)
    on conflict(user_id) do nothing;
    if found then
      select * into v_offer from public.recharge_offers where id=true;
      if v_offer.is_active and v_offer.gift_count>0 then
        foreach v_gift_id in array coalesce(v_offer.gift_ids,'{}'::uuid[]) loop
          v_index:=v_index+1;
          exit when v_index>v_offer.gift_count;
          insert into public.gift_bag(user_id,gift_id,source_topup_id,reward_index,unlock_at,expires_at)
          values(v_topup.user_id,v_gift_id,v_topup.id,v_index,
            now()+make_interval(hours=>((v_index-1)*v_offer.gift_release_hours)),
            now()+make_interval(hours=>((v_index-1)*v_offer.gift_release_hours))+make_interval(days=>v_offer.gift_validity_days))
          on conflict(source_topup_id,reward_index) do nothing;
        end loop;
      end if;
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.confirm_coin_topup(text,text,bigint) from public,anon,authenticated;
grant execute on function public.confirm_coin_topup(text,text,bigint) to service_role;

create or replace function public.send_gift_from_bag(
  p_live_id uuid,p_bag_item_id uuid,p_recipient_id uuid,p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_user uuid:=auth.uid();
  v_item public.gift_bag%rowtype;
  v_live public.lives%rowtype;
  v_gift public.gifts%rowtype;
  v_recipient uuid;
  v_live_gift uuid;
begin
  if v_user is null then raise exception 'Authentification requise.'; end if;
  if p_request_id is null then raise exception 'Identifiant de requête requis.'; end if;
  select * into v_item from public.gift_bag where id=p_bag_item_id and user_id=v_user
    and sent_at is null and unlock_at<=now() and expires_at>now() for update;
  if not found then raise exception 'Ce cadeau est indisponible ou expiré.'; end if;
  select * into v_live from public.lives where id=p_live_id and status='live' for share;
  if not found then raise exception 'Ce live est introuvable ou terminé.'; end if;
  if p_recipient_id is not null and p_recipient_id not in (v_live.host_id,v_live.opponent_id) then
    raise exception 'Destinataire non autorisé pour ce live.';
  end if;
  v_recipient:=coalesce(p_recipient_id,v_live.host_id);
  select * into v_gift from public.gifts where id=v_item.gift_id and is_active for share;
  if not found then raise exception 'Ce cadeau n’est plus disponible.'; end if;
  insert into public.live_gifts(live_id,gift_id,sender_id,recipient_id,quantity,unit_price,total_price)
  values(p_live_id,v_item.gift_id,v_user,v_recipient,1,0,0) returning id into v_live_gift;
  update public.gift_bag set sent_at=now() where id=v_item.id and sent_at is null;
  return jsonb_build_object('live_gift_id',v_live_gift,'coins_balance',null,'total_price',0,'request_id',p_request_id,'from_bag',true);
end;
$$;
revoke all on function public.send_gift_from_bag(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.send_gift_from_bag(uuid,uuid,uuid,uuid) to authenticated;
