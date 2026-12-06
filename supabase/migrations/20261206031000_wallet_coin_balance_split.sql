-- Partie 3 — séparation du solde acheté et du solde bonus
-- À exécuter manuellement après 20261206030000.

begin;

alter table public.wallets
  add column if not exists purchased_coins_balance bigint not null default 0,
  add column if not exists bonus_coins_balance bigint not null default 0;

update public.wallets
set purchased_coins_balance = coins_balance,
    bonus_coins_balance = 0
where purchased_coins_balance = 0
  and bonus_coins_balance = 0
  and coins_balance > 0;

create table if not exists public.wallet_coin_bonus_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topup_id uuid not null references public.coin_topups(id) on delete cascade,
  coins_granted bigint not null check (coins_granted > 0),
  coins_remaining bigint not null check (coins_remaining >= 0 and coins_remaining <= coins_granted),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (topup_id, expires_at)
);

alter table public.wallet_coin_bonus_lots enable row level security;
revoke all on public.wallet_coin_bonus_lots from public, anon, authenticated;
grant all on public.wallet_coin_bonus_lots to service_role;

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

    select coalesce(sum(coins_remaining), 0)
      into v_expired
    from public.wallet_coin_bonus_lots
    where user_id = old.user_id
      and coins_remaining > 0
      and expires_at is not null
      and expires_at <= now()
    for update;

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

drop trigger if exists trg_sync_wallet_coin_buckets on public.wallets;
create trigger trg_sync_wallet_coin_buckets
before update of coins_balance on public.wallets
for each row execute function public.sync_wallet_coin_buckets();

create or replace function public.confirm_coin_topup(
  p_merchant_transaction_id text,
  p_provider_transaction_id text,
  p_paid_amount_xof bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_topup public.coin_topups%rowtype;
  v_wallet public.wallets%rowtype;
  v_offer public.recharge_offers%rowtype;
  v_gift_id uuid;
  v_index integer := 0;
  v_claim_rows integer := 0;
  v_phone_claim_rows integer := 0;
  v_offer_bonus bigint := 0;
begin
  select * into v_topup from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id for update;
  if not found then return false; end if;
  if v_topup.status = 'paid' then return true; end if;
  if v_topup.status = 'refunded' then raise exception 'Une transaction remboursée ne peut pas être créditée.'; end if;
  if p_provider_transaction_id is null or btrim(p_provider_transaction_id) = '' then raise exception 'Identifiant de transaction fournisseur manquant.'; end if;
  if p_paid_amount_xof is distinct from v_topup.amount_xof then raise exception 'Montant CinetPay différent du montant attendu.'; end if;
  if v_topup.provider_transaction_id is not null and v_topup.provider_transaction_id <> p_provider_transaction_id then raise exception 'Identifiant de transaction CinetPay incohérent.'; end if;
  if exists (select 1 from public.coin_topups t where t.provider_transaction_id = p_provider_transaction_id and t.id <> v_topup.id and t.status = 'paid') then
    raise exception 'Cette transaction fournisseur a déjà été utilisée.';
  end if;

  select * into v_offer from public.recharge_offers where id = true;
  if v_topup.is_first_topup and v_offer.is_active then
    insert into public.recharge_offer_claims(user_id, topup_id)
    values (v_topup.user_id, v_topup.id)
    on conflict (user_id) do nothing;
    get diagnostics v_claim_rows = row_count;

    if v_claim_rows = 1 and v_topup.payer_phone_hash is not null then
      insert into public.recharge_offer_phone_claims(phone_hash, user_id, topup_id)
      values (v_topup.payer_phone_hash, v_topup.user_id, v_topup.id)
      on conflict do nothing;
      get diagnostics v_phone_claim_rows = row_count;
      if v_phone_claim_rows = 1 then
        v_offer_bonus := least(greatest(v_topup.offer_bonus, 0), greatest(coalesce(v_offer.bonus_max_coins, 10000), 0));
      end if;
    end if;
  end if;

  insert into public.wallets(user_id, coins_balance, purchased_coins_balance, bonus_coins_balance, currency)
  values (v_topup.user_id, v_topup.coins + v_topup.bonus + v_offer_bonus, v_topup.coins, v_topup.bonus + v_offer_bonus, 'XOF')
  on conflict (user_id) do update
    set coins_balance = public.wallets.coins_balance + excluded.coins_balance,
        purchased_coins_balance = public.wallets.purchased_coins_balance + excluded.purchased_coins_balance,
        bonus_coins_balance = public.wallets.bonus_coins_balance + excluded.bonus_coins_balance,
        updated_at = now()
  returning * into v_wallet;

  if v_topup.bonus > 0 then
    insert into public.wallet_coin_bonus_lots(user_id, topup_id, coins_granted, coins_remaining, expires_at)
    values (v_topup.user_id, v_topup.id, v_topup.bonus, v_topup.bonus, null)
    on conflict (topup_id, expires_at) do nothing;
  end if;
  if v_offer_bonus > 0 then
    insert into public.wallet_coin_bonus_lots(user_id, topup_id, coins_granted, coins_remaining, expires_at)
    values (v_topup.user_id, v_topup.id, v_offer_bonus, v_offer_bonus, now() + make_interval(days => greatest(coalesce(v_offer.duration_days, 7), 1)))
    on conflict (topup_id, expires_at) do nothing;
  end if;

  update public.coin_topups
  set status = 'paid',
      offer_bonus = v_offer_bonus,
      provider_transaction_id = p_provider_transaction_id,
      payment_method = coalesce(payment_method, 'CinetPay Mobile Money'),
      confirmed_at = now(),
      updated_at = now()
  where id = v_topup.id;

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_topup.user_id, 'coin_topup', v_topup.amount_xof, 'XOF', 'completed',
    'coin-topup:' || v_topup.id::text, 'Recharge de coins Moshi',
    jsonb_build_object(
      'coins', v_topup.coins,
      'pack_bonus', v_topup.bonus,
      'offer_bonus', v_offer_bonus,
      'operator', v_topup.operator,
      'merchant_transaction_id', v_topup.merchant_transaction_id,
      'provider_transaction_id', p_provider_transaction_id
    )
  );

  if v_claim_rows = 1 and v_phone_claim_rows = 1 and v_offer.gift_count > 0 then
    foreach v_gift_id in array coalesce(v_offer.gift_ids, '{}'::uuid[]) loop
      v_index := v_index + 1;
      exit when v_index > v_offer.gift_count;
      insert into public.gift_bag(user_id, gift_id, source_topup_id, reward_index, unlock_at, expires_at)
      values (
        v_topup.user_id, v_gift_id, v_topup.id, v_index,
        now() + make_interval(hours => ((v_index - 1) * v_offer.gift_release_hours)),
        now() + make_interval(hours => ((v_index - 1) * v_offer.gift_release_hours)) + make_interval(days => v_offer.gift_validity_days)
      )
      on conflict (source_topup_id, reward_index) do nothing;
    end loop;
  end if;

  return true;
end;
$function$;

revoke all on function public.confirm_coin_topup(text,text,bigint) from public, anon, authenticated;
grant execute on function public.confirm_coin_topup(text,text,bigint) to service_role;

commit;
