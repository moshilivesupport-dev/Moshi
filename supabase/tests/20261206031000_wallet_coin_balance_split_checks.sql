-- Vérifications Partie 3 : séparation des coins achetés et bonus.
-- À exécuter après 20261206031000. Aucun paiement n'est lancé.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='wallets' and column_name='purchased_coins_balance'
  ) then raise exception 'wallets.purchased_coins_balance absent.'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='wallets' and column_name='bonus_coins_balance'
  ) then raise exception 'wallets.bonus_coins_balance absent.'; end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='wallet_coin_bonus_lots' and c.relrowsecurity
  ) then raise exception 'RLS doit être activé sur wallet_coin_bonus_lots.'; end if;
  if not exists (
    select 1 from pg_trigger
    where tgname='trg_sync_wallet_coin_buckets' and not tgisinternal
  ) then raise exception 'Le déclencheur de séparation des soldes est absent.'; end if;
  if pg_get_functiondef('public.confirm_coin_topup(text,text,bigint)'::regprocedure) not ilike '%purchased_coins_balance%'
     or pg_get_functiondef('public.confirm_coin_topup(text,text,bigint)'::regprocedure) not ilike '%wallet_coin_bonus_lots%' then
    raise exception 'La confirmation de recharge ne répartit pas les coins achetés et bonus.';
  end if;
  if has_table_privilege('anon','public.wallet_coin_bonus_lots','SELECT')
     or has_table_privilege('authenticated','public.wallet_coin_bonus_lots','SELECT') then
    raise exception 'Les lots de bonus ne doivent pas être lisibles directement par les clients.';
  end if;
end $$;

select
  count(*) as wallets,
  coalesce(sum(coins_balance),0) as total_coins,
  coalesce(sum(purchased_coins_balance),0) as purchased_coins,
  coalesce(sum(bonus_coins_balance),0) as bonus_coins
from public.wallets;
