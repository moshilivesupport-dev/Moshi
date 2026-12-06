-- Retour arrière séparation des soldes coins achetés / bonus.
begin;
drop trigger if exists trg_sync_wallet_coin_buckets on public.wallets;
drop function if exists public.sync_wallet_coin_buckets();
drop table if exists public.wallet_coin_bonus_lots;
alter table public.wallets drop column if exists purchased_coins_balance;
alter table public.wallets drop column if exists bonus_coins_balance;
-- La migration 20261206030000 reste responsable de la fonction confirm_coin_topup.
commit;
