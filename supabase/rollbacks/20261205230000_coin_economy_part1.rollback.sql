-- Rollback for 20261205230000_coin_economy_part1.sql
begin;

-- Refuse rollback if custom top-ups have already been created; they cannot be
-- represented by the old NOT NULL pack_id schema without data loss.
do $$
begin
  if exists (select 1 from public.coin_topups where pack_id is null or custom_coins is not null) then
    raise exception 'Rollback refusé : des recharges personnalisées existent. Traite-les avant le retour arrière.';
  end if;
end $$;

drop trigger if exists coin_topups_validate_economy on public.coin_topups;
drop function if exists public.moshi_validate_coin_topup();

alter table public.coin_topups
  drop constraint if exists coin_topups_pack_or_custom_check,
  drop constraint if exists coin_topups_custom_minimum_check,
  drop column if exists custom_coins;
alter table public.coin_topups alter column pack_id set not null;
alter table public.coin_topups add constraint coin_topups_amount_xof_check check (amount_xof >= 750);

-- Keep price_at_send and its immutability trigger: deleting this audit field would destroy
-- the historical price snapshot for sends created after the migration.

drop trigger if exists gifts_derive_tier_from_price on public.gifts;
drop function if exists public.moshi_assign_gift_tier();

drop trigger if exists gift_tiers_contiguous_guard on public.gift_tiers;
drop function if exists public.moshi_assert_gift_tiers_contiguous();

drop trigger if exists coin_economy_reprice_packs on public.coin_economy_config;
drop function if exists public.moshi_reprice_coin_packs();
drop trigger if exists coin_packs_calculate_price on public.coin_packs;
drop function if exists public.moshi_set_coin_pack_price();
drop function if exists public.moshi_coin_price_fcfa(bigint);

-- Restore the exact pack catalog captured before migration. Keep any newly-created pack
-- referenced by a top-up, but deactivate it so it cannot be purchased after rollback.
update public.coin_packs p set is_active = false, is_popular = false
where not exists (select 1 from public.coin_packs_part1_backup b where b.id = p.id)
  and exists (select 1 from public.coin_topups t where t.pack_id = p.id);
delete from public.coin_packs p
where not exists (select 1 from public.coin_packs_part1_backup b where b.id = p.id)
  and not exists (select 1 from public.coin_topups t where t.pack_id = p.id);
update public.coin_packs p
set name = b.name,
    coins = b.coins,
    price_fcfa = b.price_fcfa,
    bonus = b.bonus,
    is_popular = b.is_popular,
    is_active = b.is_active,
    sort_order = b.sort_order,
    updated_at = b.updated_at
from public.coin_packs_part1_backup b
where p.id = b.id;
drop table public.coin_packs_part1_backup;
update public.gifts g
set price = b.original_price,
    coin_tier = b.coin_tier, animation_tier = b.animation_tier
from public.gift_tier_fields_part1_backup b
where g.id = b.id;
drop table public.gift_tier_fields_part1_backup;

drop index if exists public.coin_packs_coins_uidx;
alter table public.coin_packs
  drop column if exists tag,
  alter column price_fcfa type numeric(14,2) using price_fcfa::numeric(14,2);

drop table if exists public.payment_limits;
drop policy if exists gift_tiers_public_read on public.gift_tiers;
drop table if exists public.gift_tiers;
drop policy if exists coin_economy_config_public_read on public.coin_economy_config;
drop table if exists public.coin_economy_config;

alter table public.wallets alter column balance type numeric(16,2) using balance::numeric(16,2);
alter table public.wallet_transactions alter column amount type numeric(16,2) using amount::numeric(16,2);
alter table public.creator_gift_earnings
  alter column gross_value_xof type numeric(20,6) using gross_value_xof::numeric(20,6),
  alter column creator_share_xof type numeric(20,6) using creator_share_xof::numeric(20,6),
  alter column moshi_share_xof type numeric(20,6) using moshi_share_xof::numeric(20,6),
  alter column conversion_xof type numeric(12,2) using conversion_xof::numeric(12,2);

commit;
