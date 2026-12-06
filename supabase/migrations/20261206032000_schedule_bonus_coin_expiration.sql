-- Partie 3 — expiration effective des coins bonus.
-- Dépend de 20261206031000_wallet_coin_balance_split.sql.
-- Aucun solde réel n'est modifié lors de l'installation : le traitement est planifié toutes les 15 minutes.

begin;

create or replace function public.sync_wallet_coin_buckets()
returns trigger
language plpgsql
security definer
set search_path = ''
as $trigger$
declare
  v_expired bigint := 0;
  v_spend bigint := 0;
  v_bonus_spend bigint := 0;
  v_remaining bigint := 0;
  v_lot public.wallet_coin_bonus_lots%rowtype;
  v_take bigint := 0;
begin
  if new.coins_balance > old.coins_balance then
    if new.purchased_coins_balance = old.purchased_coins_balance
       and new.bonus_coins_balance = old.bonus_coins_balance then
      new.purchased_coins_balance := old.purchased_coins_balance + (new.coins_balance - old.coins_balance);
    end if;
    return new;
  end if;

  if new.coins_balance < old.coins_balance then
    -- Une opération serveur explicite (expiration/remboursement) fournit déjà
    -- les trois nouveaux soldes cohérents : ne pas la recalculer comme une dépense.
    if new.purchased_coins_balance + new.bonus_coins_balance = new.coins_balance
       and (new.purchased_coins_balance <> old.purchased_coins_balance
         or new.bonus_coins_balance <> old.bonus_coins_balance) then
      return new;
    end if;

    v_spend := old.coins_balance - new.coins_balance;

    select coalesce(sum(coins_remaining), 0)
      into v_expired
    from public.wallet_coin_bonus_lots
    where user_id = old.user_id
      and coins_remaining > 0
      and expires_at is not null
      and expires_at <= now();

    update public.wallet_coin_bonus_lots
    set coins_remaining = 0
    where user_id = old.user_id
      and coins_remaining > 0
      and expires_at is not null
      and expires_at <= now();

    v_expired := least(v_expired, old.bonus_coins_balance);
    v_bonus_spend := least(greatest(old.bonus_coins_balance - v_expired, 0), v_spend);

    if old.coins_balance < v_spend + v_expired
       or old.purchased_coins_balance < (v_spend - v_bonus_spend) then
      raise exception 'Solde disponible insuffisant après expiration des coins bonus.';
    end if;

    v_remaining := v_bonus_spend;
    for v_lot in
      select *
      from public.wallet_coin_bonus_lots
      where user_id = old.user_id
        and coins_remaining > 0
        and (expires_at is null or expires_at > now())
      order by expires_at asc nulls last, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_lot.coins_remaining, v_remaining);
      update public.wallet_coin_bonus_lots
      set coins_remaining = coins_remaining - v_take
      where id = v_lot.id;
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'Répartition des coins bonus incohérente.';
    end if;

    new.coins_balance := new.coins_balance - v_expired;
    new.bonus_coins_balance := greatest(old.bonus_coins_balance - v_expired - v_bonus_spend, 0);
    new.purchased_coins_balance := old.purchased_coins_balance - (v_spend - v_bonus_spend);
  end if;

  return new;
end;
$trigger$;

revoke all on function public.sync_wallet_coin_buckets() from public, anon, authenticated;

create or replace function public.expire_wallet_bonus_coins()
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_wallet record;
  v_expired bigint;
  v_total_expired bigint := 0;
begin
  for v_wallet in
    select w.id, w.user_id
    from public.wallets w
    where exists (
      select 1
      from public.wallet_coin_bonus_lots l
      where l.user_id = w.user_id
        and l.coins_remaining > 0
        and l.expires_at is not null
        and l.expires_at <= now()
    )
    order by w.id
    for update of w skip locked
  loop
    select coalesce(sum(l.coins_remaining), 0)
      into v_expired
    from public.wallet_coin_bonus_lots l
    where l.user_id = v_wallet.user_id
      and l.coins_remaining > 0
      and l.expires_at is not null
      and l.expires_at <= now();

    if v_expired > 0 then
      update public.wallet_coin_bonus_lots
      set coins_remaining = 0
      where user_id = v_wallet.user_id
        and coins_remaining > 0
        and expires_at is not null
        and expires_at <= now();

      update public.wallets
      set coins_balance = greatest(coins_balance - least(v_expired, bonus_coins_balance), 0),
          bonus_coins_balance = greatest(bonus_coins_balance - v_expired, 0),
          updated_at = now()
      where id = v_wallet.id;

      v_total_expired := v_total_expired + v_expired;
    end if;
  end loop;

  return v_total_expired;
end;
$function$;

revoke all on function public.expire_wallet_bonus_coins() from public, anon, authenticated;
grant execute on function public.expire_wallet_bonus_coins() to service_role;

do $schedule$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'moshi-expire-wallet-bonus-coins'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
  perform cron.schedule(
    'moshi-expire-wallet-bonus-coins',
    '*/15 * * * *',
    'select public.expire_wallet_bonus_coins();'
  );
end;
$schedule$;

commit;
