-- Tests statiques de la migration d'expiration des coins bonus.
do $$
begin
  if to_regclass('public.wallet_coin_purchase_lots') is null then raise exception 'Lots de coins achetés absents.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='wallet_coin_bonus_lots' and column_name='coins_expired') then raise exception 'Le suivi des coins bonus expirés est absent.'; end if;
  if not exists (select 1 from pg_proc where oid = 'public.expire_wallet_bonus_coins()'::regprocedure) then
    raise exception 'Fonction d’expiration des coins bonus absente.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_sync_wallet_coin_buckets' and not tgisinternal) then
    raise exception 'Déclencheur de séparation des soldes absent.';
  end if;
  if not exists (select 1 from cron.job where jobname = 'moshi-expire-wallet-bonus-coins' and schedule = '*/15 * * * *') then
    raise exception 'La tâche cron d’expiration toutes les 15 minutes est absente.';
  end if;
  if has_function_privilege('anon','public.expire_wallet_bonus_coins()','EXECUTE')
     or has_function_privilege('authenticated','public.expire_wallet_bonus_coins()','EXECUTE') then
    raise exception 'La fonction d’expiration ne doit pas être accessible aux clients.';
  end if;
end $$;
