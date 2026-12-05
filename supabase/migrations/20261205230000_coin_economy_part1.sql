-- Moshi Part 1: coin economy configuration, gift tiers, recharge packs and limits.
-- Only the 242 active catalog gifts are repriced and classified.
-- Seven legacy gifts remain inactive in the database to preserve historical foreign-key/audit references.
begin;

-- Fail safely unless the canonical catalog is exactly 242 active gifts and the seven
-- legacy gifts are still disabled. Never reactivate or price these legacy rows.
do $$
begin
  if (select count(*) from public.gifts where is_active = true) <> 242 then
    raise exception 'Migration interrompue : le catalogue doit contenir exactement 242 cadeaux actifs.';
  end if;
  if (select count(*) from public.gifts where is_active is distinct from true) <> 7 then
    raise exception 'Migration interrompue : les 7 anciens cadeaux doivent rester désactivés.';
  end if;
  if exists (
    select 1 from public.gifts
    where id in ('c9adee59-d7a9-4e9d-827a-2e57b0cff089','53e19cd6-e45a-49cf-94cb-a6a358962046','103bc452-92cf-4b7f-bde2-3f4887b74b2d','fb9de9b3-bc55-403b-86b6-ad12fd7e974f','2eee99fc-c00c-486c-8b20-ff14e024eadf','592d4b17-2875-4f61-9b91-9996e8fc1af3','508ff3db-18d8-4817-abee-d76cdc2db20e')
      and is_active is distinct from false
  ) then
    raise exception 'Migration interrompue : un des 7 anciens cadeaux a été réactivé.';
  end if;
end $$;

-- Preserve the current pack catalog so the rollback can restore it exactly.
create table public.coin_packs_part1_backup as
select * from public.coin_packs;
create table public.gift_tier_fields_part1_backup as
select id, price as original_price, coin_tier, animation_tier from public.gifts where is_active = true;

-- Monetary columns used by the coin wallet/gift economy are integers.
do $$
begin
  if exists (select 1 from public.coin_packs where price_fcfa <> trunc(price_fcfa)) then
    raise exception 'Migration interrompue : un prix de pack contient des décimales.';
  end if;
  if exists (select 1 from public.wallets where balance <> trunc(balance)) then
    raise exception 'Migration interrompue : un solde portefeuille contient des décimales.';
  end if;
  if exists (select 1 from public.wallet_transactions where amount <> trunc(amount)) then
    raise exception 'Migration interrompue : une transaction portefeuille contient des décimales.';
  end if;
  if exists (select 1 from public.creator_gift_earnings where
      gross_value_xof <> trunc(gross_value_xof)
      or creator_share_xof <> trunc(creator_share_xof)
      or moshi_share_xof <> trunc(moshi_share_xof)
      or conversion_xof <> trunc(conversion_xof)) then
    raise exception 'Migration interrompue : un gain cadeau contient des fractions de FCFA. Aucune donnée historique ne sera arrondie.';
  end if;
end $$;

alter table public.coin_packs
  alter column price_fcfa type bigint using price_fcfa::bigint,
  add column tag text;

alter table public.wallets
  alter column balance type bigint using balance::bigint;

alter table public.wallet_transactions
  alter column amount type bigint using amount::bigint;

alter table public.creator_gift_earnings
  alter column gross_value_xof type bigint using gross_value_xof::bigint,
  alter column creator_share_xof type bigint using creator_share_xof::bigint,
  alter column moshi_share_xof type bigint using moshi_share_xof::bigint,
  alter column conversion_xof type bigint using conversion_xof::bigint;

create table public.coin_economy_config (
  id boolean primary key default true check (id),
  coin_value_numerator bigint not null check (coin_value_numerator > 0),
  coin_value_denominator bigint not null check (coin_value_denominator > 0),
  min_purchase_fcfa bigint not null check (min_purchase_fcfa >= 1),
  min_purchase_coins bigint not null check (min_purchase_coins >= 1),
  large_purchase_confirmation_coins bigint not null check (large_purchase_confirmation_coins >= 1),
  updated_at timestamptz not null default now()
);
insert into public.coin_economy_config
  (id, coin_value_numerator, coin_value_denominator, min_purchase_fcfa, min_purchase_coins, large_purchase_confirmation_coins)
values (true, 3, 4, 750, 1000, 50000);

create or replace function public.moshi_coin_price_fcfa(p_coins bigint)
returns bigint
language plpgsql
stable
set search_path = ''
as $$
declare
  v_num bigint;
  v_den bigint;
begin
  if p_coins is null or p_coins < 0 then
    raise exception 'Nombre de coins invalide.';
  end if;
  select coin_value_numerator, coin_value_denominator
    into v_num, v_den
  from public.coin_economy_config where id = true;
  if not found or v_den <= 0 then
    raise exception 'Configuration de valeur des coins introuvable.';
  end if;
  return ceil((p_coins::numeric * v_num::numeric) / v_den::numeric)::bigint;
end;
$$;

create or replace function public.moshi_set_coin_pack_price()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_min bigint;
  v_min_fcfa bigint;
begin
  select min_purchase_coins, min_purchase_fcfa into v_min, v_min_fcfa
  from public.coin_economy_config where id = true;
  if new.coins < v_min or public.moshi_coin_price_fcfa(new.coins) < v_min_fcfa then
    raise exception 'Le minimum d''achat est de % coins (% FCFA)', v_min, v_min_fcfa;
  end if;
  new.price_fcfa := public.moshi_coin_price_fcfa(new.coins);
  new.bonus := 0;
  return new;
end;
$$;

create trigger coin_packs_calculate_price
before insert or update of coins on public.coin_packs
for each row execute function public.moshi_set_coin_pack_price();

create or replace function public.moshi_reprice_coin_packs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.coin_packs set coins = coins, updated_at = now();
  return new;
end;
$$;

create trigger coin_economy_reprice_packs
after update of coin_value_numerator, coin_value_denominator on public.coin_economy_config
for each row execute function public.moshi_reprice_coin_packs();

create unique index coin_packs_coins_uidx on public.coin_packs(coins);
update public.coin_packs
set is_active = false, is_popular = false, tag = null, bonus = 0, updated_at = now();

insert into public.coin_packs (name, coins, price_fcfa, bonus, is_popular, is_active, sort_order, tag)
values
  ('1 000 coins', 1000, public.moshi_coin_price_fcfa(1000), 0, true, true, 1, 'Populaire'),
  ('2 000 coins', 2000, public.moshi_coin_price_fcfa(2000), 0, false, true, 2, null),
  ('5 000 coins', 5000, public.moshi_coin_price_fcfa(5000), 0, false, true, 3, null),
  ('10 000 coins', 10000, public.moshi_coin_price_fcfa(10000), 0, false, true, 4, null),
  ('20 000 coins', 20000, public.moshi_coin_price_fcfa(20000), 0, false, true, 5, null),
  ('50 000 coins', 50000, public.moshi_coin_price_fcfa(50000), 0, false, true, 6, 'Meilleure valeur'),
  ('100 000 coins', 100000, public.moshi_coin_price_fcfa(100000), 0, false, true, 7, null),
  ('200 000 coins', 200000, public.moshi_coin_price_fcfa(200000), 0, false, true, 8, null),
  ('500 000 coins', 500000, public.moshi_coin_price_fcfa(500000), 0, false, true, 9, null)
on conflict (coins) do update set
  name = excluded.name,
  price_fcfa = excluded.price_fcfa,
  bonus = 0,
  is_popular = excluded.is_popular,
  is_active = true,
  sort_order = excluded.sort_order,
  tag = excluded.tag,
  updated_at = now();

create table public.gift_tiers (
  id text primary key,
  name text not null unique,
  price_min bigint not null check (price_min >= 1),
  price_max bigint not null check (price_max >= price_min),
  sort_order integer not null unique,
  type_animation text not null check (type_animation in ('banner','overlay','fullscreen'))
);
insert into public.gift_tiers (id, name, price_min, price_max, sort_order, type_animation)
values
  ('popular', 'Populaire', 10, 5000, 1, 'banner'),
  ('premium', 'Premium', 5001, 50000, 2, 'overlay'),
  ('elite', 'Élite', 50001, 500000, 3, 'fullscreen');

create or replace function public.moshi_assert_gift_tiers_contiguous()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_count integer := 0;
  v_previous_max bigint := null;
begin
  for r in select price_min, price_max, sort_order from public.gift_tiers order by sort_order loop
    v_count := v_count + 1;
    if r.price_min > r.price_max then
      raise exception 'Palier invalide : le prix minimum dépasse le prix maximum.';
    end if;
    if v_count = 1 and r.price_min <> 10 then
      raise exception 'Les paliers doivent commencer à 10 coins.';
    end if;
    if v_previous_max is not null and r.price_min <> v_previous_max + 1 then
      raise exception 'Les paliers de cadeaux doivent être continus, sans chevauchement ni trou.';
    end if;
    v_previous_max := r.price_max;
  end loop;
  if v_count <> 3 then
    raise exception 'Moshi doit conserver exactement trois paliers de cadeaux.';
  end if;
  return null;
end;
$$;

create constraint trigger gift_tiers_contiguous_guard
after insert or update or delete on public.gift_tiers
deferrable initially deferred
for each row execute function public.moshi_assert_gift_tiers_contiguous();

create or replace function public.moshi_assign_gift_tier()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tier public.gift_tiers%rowtype;
  v_max bigint;
begin
  select * into v_tier
  from public.gift_tiers
  where new.price between price_min and price_max
  order by sort_order
  limit 1;
  if not found then
    select max(price_max) into v_max from public.gift_tiers;
    raise exception 'Prix cadeau invalide : % coins est hors des paliers configurés (10 à % coins).',
      new.price, coalesce(v_max, 0);
  end if;
  new.coin_tier := case when v_tier.id = 'popular' then 'populaire' else v_tier.id end;
  new.animation_tier := v_tier.type_animation;
  return new;
end;
$$;

create trigger gifts_derive_tier_from_price
before insert or update of price on public.gifts
for each row execute function public.moshi_assign_gift_tier();

-- Apply the exact approved price mapping from the Part 1 proposal.
-- Every active gift keeps its identity and relative order; only its current price is updated.
update public.gifts
set price = case price
  when 10000 then 6000
  when 15000 then 8000
  when 20000 then 10000
  when 25000 then 15000
  when 30000 then 20000
  when 40000 then 30000
  when 75000 then 80000
  when 350000 then 300000
  else price
end
where is_active = true
  and price in (10000,15000,20000,25000,30000,40000,75000,350000);

update public.gifts g
set coin_tier = case when t.id = 'popular' then 'populaire' else t.id end,
    animation_tier = t.type_animation
from public.gift_tiers t
where g.is_active = true
  and g.price between t.price_min and t.price_max;

alter table public.live_gifts add column price_at_send bigint;
update public.live_gifts set price_at_send = unit_price where price_at_send is null;
alter table public.live_gifts alter column price_at_send set not null;

create or replace function public.moshi_snapshot_gift_price_at_send()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.price_at_send := coalesce(new.price_at_send, new.unit_price);
  elsif new.price_at_send is distinct from old.price_at_send then
    raise exception 'Le prix historique d''un cadeau envoyé est immuable.';
  end if;
  return new;
end;
$$;

create trigger live_gifts_price_at_send_immutable
before insert or update of price_at_send on public.live_gifts
for each row execute function public.moshi_snapshot_gift_price_at_send();

alter table public.coin_topups alter column pack_id drop not null;
alter table public.coin_topups add column custom_coins bigint;
alter table public.coin_topups
  add constraint coin_topups_pack_or_custom_check
  check ((pack_id is not null and custom_coins is null) or (pack_id is null and custom_coins is not null)),
  add constraint coin_topups_custom_minimum_check
  check (custom_coins is null or custom_coins > 0);
alter table public.coin_topups drop constraint coin_topups_amount_xof_check;

create table public.payment_limits (
  operator text primary key check (operator in ('TMONEY_TG','MOOV_TG')),
  max_transaction_fcfa bigint not null check (max_transaction_fcfa >= 750),
  max_daily_fcfa bigint not null check (max_daily_fcfa >= max_transaction_fcfa),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.payment_limits (operator, max_transaction_fcfa, max_daily_fcfa)
select op.operator, r.max_per_transaction_xof, r.max_per_day_xof
from public.recharge_offers r
cross join (values ('TMONEY_TG'::text), ('MOOV_TG'::text)) as op(operator)
where r.id = true;

-- DB-level validation prevents any API/client from creating an under-minimum or mispriced top-up.
create or replace function public.moshi_validate_coin_topup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config public.coin_economy_config%rowtype;
  v_pack public.coin_packs%rowtype;
  v_limit public.payment_limits%rowtype;
  v_daily bigint;
begin
  select * into v_config from public.coin_economy_config where id = true;
  if not found then
    raise exception 'Configuration des coins indisponible.';
  end if;
  if new.coins < v_config.min_purchase_coins or new.amount_xof < v_config.min_purchase_fcfa then
    raise exception 'Le minimum d''achat est de % coins (% FCFA)', v_config.min_purchase_coins, v_config.min_purchase_fcfa;
  end if;

  if new.pack_id is not null then
    select * into v_pack from public.coin_packs where id = new.pack_id and is_active = true;
    if not found or new.custom_coins is not null or new.coins <> v_pack.coins then
      raise exception 'Pack de coins invalide ou indisponible.';
    end if;
  else
    if new.custom_coins is null or new.custom_coins <> new.coins then
      raise exception 'Montant personnalisé invalide.';
    end if;
  end if;

  if new.amount_xof <> public.moshi_coin_price_fcfa(new.coins) then
    raise exception 'Le montant à payer ne correspond pas à la valeur exacte des coins.';
  end if;

  if new.operator is null then
    raise exception 'Opérateur Mobile Money manquant.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || new.operator, 0));
  select * into v_limit from public.payment_limits
  where operator = new.operator and is_active = true;
  if not found then
    raise exception 'Cet opérateur Mobile Money n''est pas disponible pour les recharges.';
  end if;
  if new.amount_xof > v_limit.max_transaction_fcfa then
    raise exception 'Le montant dépasse la limite par transaction. Effectue plusieurs recharges.';
  end if;

  select coalesce(sum(amount_xof), 0) into v_daily
  from public.coin_topups
  where user_id = new.user_id
    and operator = new.operator
    and created_at >= now() - interval '24 hours'
    and status in ('pending','paid','failed','expired','cancelled');
  if v_daily + new.amount_xof > v_limit.max_daily_fcfa then
    raise exception 'La limite quotidienne est dépassée. Effectue plusieurs recharges ou réessaie plus tard.';
  end if;
  return new;
end;
$$;

create trigger coin_topups_validate_economy
before insert or update of user_id, pack_id, custom_coins, coins, amount_xof, operator on public.coin_topups
for each row execute function public.moshi_validate_coin_topup();

alter table public.coin_economy_config enable row level security;
create policy coin_economy_config_public_read on public.coin_economy_config
for select to anon, authenticated using (true);
grant select on public.coin_economy_config to anon, authenticated;
revoke insert, update, delete on public.coin_economy_config from anon, authenticated;

alter table public.gift_tiers enable row level security;
create policy gift_tiers_public_read on public.gift_tiers
for select to anon, authenticated using (true);
grant select on public.gift_tiers to anon, authenticated;
revoke insert, update, delete on public.gift_tiers from anon, authenticated;

alter table public.payment_limits enable row level security;
revoke all on public.payment_limits from public, anon, authenticated;
grant select, insert, update, delete on public.payment_limits to service_role;

commit;
