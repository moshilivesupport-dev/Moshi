-- Partie 3 — expiration effective des coins bonus.
-- Dépend de 20261206031000_wallet_coin_balance_split.sql.
-- Aucun solde réel n'est modifié lors de l'installation : le traitement est planifié toutes les 15 minutes.

begin;

alter table public.wallet_coin_bonus_lots
  add column if not exists coins_expired bigint not null default 0 check (coins_expired >= 0);

create table if not exists public.wallet_coin_purchase_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topup_id uuid references public.coin_topups(id) on delete cascade,
  coins_granted bigint not null check (coins_granted > 0),
  coins_remaining bigint not null check (coins_remaining >= 0 and coins_remaining <= coins_granted),
  created_at timestamptz not null default now(),
  unique (topup_id)
);
create unique index if not exists wallet_coin_purchase_lots_legacy_user_uidx
  on public.wallet_coin_purchase_lots(user_id) where topup_id is null;
alter table public.wallet_coin_purchase_lots enable row level security;
revoke all on public.wallet_coin_purchase_lots from public, anon, authenticated;
grant all on public.wallet_coin_purchase_lots to service_role;

insert into public.wallet_coin_purchase_lots(user_id, topup_id, coins_granted, coins_remaining)
select w.user_id, null, w.purchased_coins_balance, w.purchased_coins_balance
from public.wallets w
where w.purchased_coins_balance > 0
  and not exists (
    select 1 from public.wallet_coin_purchase_lots l
    where l.user_id = w.user_id and l.topup_id is null
  )
on conflict do nothing;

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
  v_purchase_spend bigint := 0;
  v_remaining bigint := 0;
  v_lot public.wallet_coin_bonus_lots%rowtype;
  v_purchase_lot public.wallet_coin_purchase_lots%rowtype;
  v_take bigint := 0;
begin
  if new.coins_balance > old.coins_balance then
    if new.purchased_coins_balance = old.purchased_coins_balance
       and new.bonus_coins_balance = old.bonus_coins_balance then
      new.purchased_coins_balance := old.purchased_coins_balance + (new.coins_balance - old.coins_balance);
      insert into public.wallet_coin_purchase_lots(user_id, topup_id, coins_granted, coins_remaining)
      values (old.user_id, null, new.coins_balance - old.coins_balance, new.coins_balance - old.coins_balance)
      on conflict (user_id) where topup_id is null
      do update set
        coins_granted = public.wallet_coin_purchase_lots.coins_granted + excluded.coins_granted,
        coins_remaining = public.wallet_coin_purchase_lots.coins_remaining + excluded.coins_remaining;
    end if;
    return new;
  end if;

  if new.coins_balance < old.coins_balance then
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
    set coins_expired = coins_expired + coins_remaining,
        coins_remaining = 0
    where user_id = old.user_id
      and coins_remaining > 0
      and expires_at is not null
      and expires_at <= now();

    v_expired := least(v_expired, old.bonus_coins_balance);
    v_bonus_spend := least(greatest(old.bonus_coins_balance - v_expired, 0), v_spend);
    v_purchase_spend := v_spend - v_bonus_spend;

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
    if v_remaining > 0 then raise exception 'Répartition des coins bonus incohérente.'; end if;

    v_remaining := v_purchase_spend;
    for v_purchase_lot in
      select *
      from public.wallet_coin_purchase_lots
      where user_id = old.user_id and coins_remaining > 0
      order by created_at asc, id asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_purchase_lot.coins_remaining, v_remaining);
      update public.wallet_coin_purchase_lots
      set coins_remaining = coins_remaining - v_take
      where id = v_purchase_lot.id;
      v_remaining := v_remaining - v_take;
    end loop;
    if v_remaining > 0 then raise exception 'Répartition des coins achetés incohérente.'; end if;

    if old.coins_balance < v_spend + v_expired
       or old.purchased_coins_balance < v_purchase_spend then
      raise exception 'Solde disponible insuffisant après expiration des coins bonus.';
    end if;

    new.coins_balance := new.coins_balance - v_expired;
    new.bonus_coins_balance := greatest(old.bonus_coins_balance - v_expired - v_bonus_spend, 0);
    new.purchased_coins_balance := old.purchased_coins_balance - v_purchase_spend;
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
      set coins_expired = coins_expired + coins_remaining,
          coins_remaining = 0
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
