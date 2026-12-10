-- Creator gift wallet: atomic coin conversion and Mobile Money withdrawal requests.
begin;

alter table public.wallets
  add column if not exists earned_coins_balance bigint not null default 0;

create table if not exists public.wallet_coin_earned_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_reference text not null unique,
  coins_granted bigint not null check (coins_granted > 0),
  coins_remaining bigint not null check (coins_remaining >= 0 and coins_remaining <= coins_granted),
  created_at timestamptz not null default now()
);
alter table public.wallet_coin_earned_lots enable row level security;
revoke all on public.wallet_coin_earned_lots from public, anon, authenticated;
grant all on public.wallet_coin_earned_lots to service_role;

alter table public.withdrawals
  add column if not exists request_id uuid,
  add column if not exists admin_note text,
  add column if not exists processed_at timestamptz,
  add column if not exists processed_by uuid references auth.users(id) on delete set null;

create unique index if not exists withdrawals_user_request_uidx
  on public.withdrawals(user_id, request_id)
  where request_id is not null;

create table if not exists public.creator_payout_settings (
  id boolean primary key default true check (id),
  min_withdrawal_xof bigint not null default 750 check (min_withdrawal_xof >= 1),
  updated_at timestamptz not null default now()
);
insert into public.creator_payout_settings(id, min_withdrawal_xof)
values (true, 750)
on conflict (id) do nothing;
alter table public.creator_payout_settings enable row level security;
revoke all on public.creator_payout_settings from public, anon, authenticated;

-- Reconcile any legacy purchased balance that predates purchase-lot tracking.
insert into public.wallet_coin_purchase_lots(user_id, topup_id, coins_granted, coins_remaining)
select w.user_id, null,
       greatest(w.purchased_coins_balance - coalesce(l.remaining, 0), 0),
       greatest(w.purchased_coins_balance - coalesce(l.remaining, 0), 0)
from public.wallets w
left join lateral (
  select sum(coins_remaining)::bigint as remaining
  from public.wallet_coin_purchase_lots x
  where x.user_id = w.user_id
) l on true
where greatest(w.purchased_coins_balance - coalesce(l.remaining, 0), 0) > 0
on conflict (user_id) where topup_id is null
do update set
  coins_granted = public.wallet_coin_purchase_lots.coins_granted + excluded.coins_granted,
  coins_remaining = public.wallet_coin_purchase_lots.coins_remaining + excluded.coins_remaining;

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
  v_earned_spend bigint := 0;
  v_remaining bigint := 0;
  v_lot public.wallet_coin_bonus_lots%rowtype;
  v_purchase_lot public.wallet_coin_purchase_lots%rowtype;
  v_earned_lot public.wallet_coin_earned_lots%rowtype;
  v_take bigint := 0;
begin
  if new.coins_balance > old.coins_balance then
    if new.purchased_coins_balance = old.purchased_coins_balance
       and new.bonus_coins_balance = old.bonus_coins_balance
       and new.earned_coins_balance = old.earned_coins_balance then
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
    if new.purchased_coins_balance + new.bonus_coins_balance + new.earned_coins_balance = new.coins_balance
       and (new.purchased_coins_balance <> old.purchased_coins_balance
         or new.bonus_coins_balance <> old.bonus_coins_balance
         or new.earned_coins_balance <> old.earned_coins_balance) then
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
    v_remaining := v_spend - v_bonus_spend;
    v_purchase_spend := least(old.purchased_coins_balance, v_remaining);
    v_earned_spend := v_remaining - v_purchase_spend;

    if v_earned_spend > old.earned_coins_balance
       or old.coins_balance < v_spend + v_expired then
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
    if v_remaining > 0 then
      raise exception 'Répartition des coins achetés incohérente.';
    end if;

    v_remaining := v_earned_spend;
    for v_earned_lot in
      select *
      from public.wallet_coin_earned_lots
      where user_id = old.user_id and coins_remaining > 0
      order by created_at asc, id asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_earned_lot.coins_remaining, v_remaining);
      update public.wallet_coin_earned_lots
      set coins_remaining = coins_remaining - v_take
      where id = v_earned_lot.id;
      v_remaining := v_remaining - v_take;
    end loop;
    if v_remaining > 0 then
      raise exception 'Répartition des coins convertis incohérente.';
    end if;

    new.coins_balance := new.coins_balance - v_expired;
    new.bonus_coins_balance := greatest(old.bonus_coins_balance - v_expired - v_bonus_spend, 0);
    new.purchased_coins_balance := old.purchased_coins_balance - v_purchase_spend;
    new.earned_coins_balance := old.earned_coins_balance - v_earned_spend;
  end if;

  return new;
end;
$trigger$;

revoke all on function public.sync_wallet_coin_buckets() from public, anon, authenticated;

create or replace function public.convert_creator_gift_balance_to_coins(
  p_amount_xof bigint,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_numerator bigint;
  v_denominator bigint;
  v_coins bigint;
  v_existing jsonb;
  v_out_reference text;
  v_in_reference text;
begin
  if v_user_id is null then raise exception 'Authentification requise.'; end if;
  if p_request_id is null then raise exception 'Identifiant de conversion requis.'; end if;
  if p_amount_xof is null or p_amount_xof < 1 then raise exception 'Montant de conversion invalide.'; end if;

  v_out_reference := 'creator-gift-convert-out:' || p_request_id::text;
  v_in_reference := 'creator-gift-convert-in:' || p_request_id::text;

  select wt.metadata into v_existing
  from public.wallet_transactions wt
  where wt.user_id = v_user_id and wt.reference = v_out_reference
  for update;

  if found then
    if (v_existing->>'amount_xof')::bigint is distinct from p_amount_xof then
      raise exception 'Cet identifiant de requête a déjà servi pour un autre montant.';
    end if;
    return jsonb_build_object(
      'success', true,
      'already_processed', true,
      'amount_xof', p_amount_xof,
      'coins_credited', (v_existing->>'coins_credited')::bigint
    );
  end if;

  select c.coin_value_numerator, c.coin_value_denominator
    into v_numerator, v_denominator
  from public.coin_economy_config c
  where c.id = true;

  if v_numerator is null or v_denominator is null or v_numerator <= 0 or v_denominator <= 0 then
    raise exception 'Configuration de conversion des coins indisponible.';
  end if;

  v_coins := floor(p_amount_xof::numeric * v_denominator::numeric / v_numerator::numeric)::bigint;
  if v_coins < 1 then raise exception 'Le montant est trop faible pour obtenir un coin.'; end if;

  insert into public.wallets(user_id, balance, coins_balance, earned_coins_balance, currency)
  values (v_user_id, 0, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_user_id
  for update;

  if v_wallet.balance < p_amount_xof then
    raise exception 'Solde de cadeaux disponibles insuffisant.';
  end if;

  update public.wallets
  set balance = balance - p_amount_xof,
      coins_balance = coins_balance + v_coins,
      earned_coins_balance = earned_coins_balance + v_coins,
      updated_at = now()
  where id = v_wallet.id;

  insert into public.wallet_coin_earned_lots(user_id, source_reference, coins_granted, coins_remaining)
  values (v_user_id, v_in_reference, v_coins, v_coins);

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_user_id, 'gift_conversion_out', p_amount_xof, 'XOF', 'completed',
    v_out_reference, 'Conversion des revenus de cadeaux en coins',
    jsonb_build_object('request_id', p_request_id, 'amount_xof', p_amount_xof, 'coins_credited', v_coins)
  );

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_user_id, 'gift_conversion_in', v_coins, 'COIN', 'completed',
    v_in_reference, 'Coins obtenus par conversion des cadeaux reçus',
    jsonb_build_object('request_id', p_request_id, 'amount_xof', p_amount_xof, 'coins_credited', v_coins)
  );

  return jsonb_build_object(
    'success', true,
    'already_processed', false,
    'amount_xof', p_amount_xof,
    'coins_credited', v_coins
  );
end;
$function$;

revoke all on function public.convert_creator_gift_balance_to_coins(bigint, uuid) from public, anon;
grant execute on function public.convert_creator_gift_balance_to_coins(bigint, uuid) to authenticated;

create or replace function public.request_creator_withdrawal(
  p_amount_xof bigint,
  p_method text,
  p_phone text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_wallet public.wallets%rowtype;
  v_limit public.payment_limits%rowtype;
  v_minimum bigint;
  v_phone text;
  v_daily_total bigint;
  v_withdrawal_id uuid;
  v_existing public.withdrawals%rowtype;
  v_reference text;
begin
  if v_user_id is null then raise exception 'Authentification requise.'; end if;
  if p_request_id is null then raise exception 'Identifiant de demande requis.'; end if;
  if p_amount_xof is null or p_amount_xof < 1 then raise exception 'Montant de retrait invalide.'; end if;
  if p_method not in ('TMONEY_TG', 'MOOV_TG') then raise exception 'Opérateur Mobile Money non pris en charge.'; end if;

  v_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  if length(v_phone) < 8 or length(v_phone) > 15 then
    raise exception 'Numéro Mobile Money invalide.';
  end if;

  select * into v_existing
  from public.withdrawals
  where user_id = v_user_id and request_id = p_request_id
  for update;
  if found then
    if v_existing.amount <> p_amount_xof
       or v_existing.method <> p_method
       or regexp_replace(coalesce(v_existing.destination->>'phone', ''), '[^0-9]', '', 'g') <> v_phone then
      raise exception 'Cet identifiant de demande a déjà été utilisé avec d''autres informations.';
    end if;
    return jsonb_build_object('success', true, 'already_processed', true, 'withdrawal_id', v_existing.id, 'status', v_existing.status);
  end if;

  select s.min_withdrawal_xof into v_minimum
  from public.creator_payout_settings s
  where s.id = true;
  v_minimum := coalesce(v_minimum, 750);
  if p_amount_xof < v_minimum then
    raise exception 'Le retrait minimum est de % FCFA.', v_minimum;
  end if;

  select * into v_limit
  from public.payment_limits
  where operator = p_method and is_active = true;
  if not found then raise exception 'Cet opérateur Mobile Money est temporairement indisponible.'; end if;
  if p_amount_xof > v_limit.max_transaction_fcfa then
    raise exception 'Le montant dépasse la limite de transaction de cet opérateur.';
  end if;

  select coalesce(sum(w.amount), 0)::bigint into v_daily_total
  from public.withdrawals w
  where w.user_id = v_user_id
    and w.method = p_method
    and w.created_at >= date_trunc('day', now())
    and w.status in ('pending', 'approved', 'paid');

  if v_daily_total + p_amount_xof > v_limit.max_daily_fcfa then
    raise exception 'La limite quotidienne de retrait pour cet opérateur serait dépassée.';
  end if;

  insert into public.wallets(user_id, balance, currency)
  values (v_user_id, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_user_id
  for update;

  if v_wallet.balance < p_amount_xof then
    raise exception 'Solde retirable insuffisant.';
  end if;

  v_withdrawal_id := gen_random_uuid();
  v_reference := 'creator-withdrawal:' || v_withdrawal_id::text;

  update public.wallets
  set balance = balance - p_amount_xof,
      updated_at = now()
  where id = v_wallet.id;

  insert into public.withdrawals(
    id, user_id, amount, currency, method, destination, status, reference, request_id
  ) values (
    v_withdrawal_id, v_user_id, p_amount_xof, 'XOF', p_method,
    jsonb_build_object('phone', v_phone, 'operator', p_method, 'country', 'TG'),
    'pending', v_reference, p_request_id
  );

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_user_id, 'withdrawal_request', p_amount_xof, 'XOF', 'pending',
    'creator-withdrawal-request:' || v_withdrawal_id::text,
    'Demande de retrait Mobile Money des revenus de cadeaux',
    jsonb_build_object('withdrawal_id', v_withdrawal_id, 'operator', p_method, 'phone', v_phone)
  );

  return jsonb_build_object('success', true, 'already_processed', false, 'withdrawal_id', v_withdrawal_id, 'status', 'pending');
end;
$function$;

revoke all on function public.request_creator_withdrawal(bigint, text, text, uuid) from public, anon;
grant execute on function public.request_creator_withdrawal(bigint, text, text, uuid) to authenticated;

create or replace function public.admin_review_creator_withdrawal(
  p_withdrawal_id uuid,
  p_new_status text,
  p_admin_note text,
  p_admin_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_withdrawal public.withdrawals%rowtype;
  v_wallet public.wallets%rowtype;
  v_ledger_id uuid;
begin
  if p_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = p_admin_id
  ) then
    raise exception 'Action réservée à l''administration Moshi.';
  end if;
  if p_new_status not in ('approved', 'rejected', 'paid') then
    raise exception 'Statut de retrait invalide.';
  end if;

  select * into v_withdrawal
  from public.withdrawals
  where id = p_withdrawal_id
  for update;
  if not found then raise exception 'Demande de retrait introuvable.'; end if;

  if v_withdrawal.status = p_new_status then
    return jsonb_build_object('success', true, 'status', v_withdrawal.status, 'already_processed', true);
  end if;

  if (v_withdrawal.status = 'pending' and p_new_status not in ('approved', 'rejected'))
     or (v_withdrawal.status = 'approved' and p_new_status not in ('paid', 'rejected'))
     or v_withdrawal.status not in ('pending', 'approved') then
    raise exception 'Transition de statut non autorisée.';
  end if;

  if p_new_status = 'rejected' then
    insert into public.wallets(user_id, balance, currency)
    values (v_withdrawal.user_id, 0, 'XOF')
    on conflict (user_id) do nothing;

    select * into v_wallet
    from public.wallets
    where user_id = v_withdrawal.user_id
    for update;

    update public.wallets
    set balance = balance + round(v_withdrawal.amount)::bigint,
        updated_at = now()
    where id = v_wallet.id;

    update public.wallet_transactions
    set status = 'cancelled'
    where reference = 'creator-withdrawal-request:' || v_withdrawal.id::text
      and status = 'pending';

    insert into public.wallet_transactions(
      wallet_id, user_id, type, amount, currency, status, reference, description, metadata
    ) values (
      v_wallet.id, v_withdrawal.user_id, 'withdrawal_refund',
      round(v_withdrawal.amount)::bigint, 'XOF', 'completed',
      'creator-withdrawal-refund:' || v_withdrawal.id::text,
      'Remboursement du solde après refus du retrait',
      jsonb_build_object('withdrawal_id', v_withdrawal.id, 'admin_id', p_admin_id)
    )
    on conflict (reference) do nothing;
  elsif p_new_status = 'paid' then
    update public.wallet_transactions
    set status = 'completed'
    where reference = 'creator-withdrawal-request:' || v_withdrawal.id::text
      and status = 'pending';
    get diagnostics v_ledger_id = row_count;
  end if;

  update public.withdrawals
  set status = p_new_status,
      admin_note = nullif(left(coalesce(p_admin_note, ''), 1000), ''),
      reviewed_by = p_admin_id,
      processed_by = p_admin_id,
      processed_at = case when p_new_status = 'paid' then now() else processed_at end,
      updated_at = now()
  where id = v_withdrawal.id;

  return jsonb_build_object('success', true, 'status', p_new_status, 'already_processed', false);
end;
$function$;

revoke all on function public.admin_review_creator_withdrawal(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_review_creator_withdrawal(uuid, text, text, uuid) to service_role;

commit;
