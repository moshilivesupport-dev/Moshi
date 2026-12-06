-- Retour arrière de l'expiration planifiée des coins bonus.
begin;

do $unschedule$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job where jobname = 'moshi-expire-wallet-bonus-coins'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$unschedule$;

drop function if exists public.expire_wallet_bonus_coins();
drop table if exists public.wallet_coin_purchase_lots;
alter table public.wallet_coin_bonus_lots drop column if exists coins_expired;

-- Restaurer la version du déclencheur installée par 20261206031000.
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
    v_spend := old.coins_balance - new.coins_balance;
    select coalesce(sum(coins_remaining), 0) into v_expired
    from public.wallet_coin_bonus_lots
    where user_id = old.user_id and coins_remaining > 0
      and expires_at is not null and expires_at <= now();
    update public.wallet_coin_bonus_lots set coins_remaining = 0
    where user_id = old.user_id and coins_remaining > 0
      and expires_at is not null and expires_at <= now();
    v_expired := least(v_expired, old.bonus_coins_balance);
    v_bonus_spend := least(greatest(old.bonus_coins_balance - v_expired, 0), v_spend);
    if old.coins_balance < v_spend + v_expired
       or old.purchased_coins_balance < (v_spend - v_bonus_spend) then
      raise exception 'Solde disponible insuffisant après expiration des coins bonus.';
    end if;
    v_remaining := v_bonus_spend;
    for v_lot in
      select * from public.wallet_coin_bonus_lots
      where user_id = old.user_id and coins_remaining > 0
        and (expires_at is null or expires_at > now())
      order by expires_at asc nulls last, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_lot.coins_remaining, v_remaining);
      update public.wallet_coin_bonus_lots set coins_remaining = coins_remaining - v_take where id = v_lot.id;
      v_remaining := v_remaining - v_take;
    end loop;
    if v_remaining > 0 then raise exception 'Répartition des coins bonus incohérente.'; end if;
    new.coins_balance := new.coins_balance - v_expired;
    new.bonus_coins_balance := greatest(old.bonus_coins_balance - v_expired - v_bonus_spend, 0);
    new.purchased_coins_balance := old.purchased_coins_balance - (v_spend - v_bonus_spend);
  end if;
  return new;
end;
$trigger$;

commit;
