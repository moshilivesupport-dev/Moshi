-- Partie 3 — remboursements confirmés, reprise des coins et dette de portefeuille.
-- Dépend de 20261206031000 et 20261206032000.
-- Les remboursements monétaires sont effectués séparément dans le compte marchand CinetPay.
-- Cette migration enregistre leur confirmation administrative et révoque les coins correspondants.

begin;

do $integer_amounts$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.coin_packs'::regclass and conname='coin_packs_price_fcfa_integer_check') then
    alter table public.coin_packs add constraint coin_packs_price_fcfa_integer_check check (price_fcfa = trunc(price_fcfa));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gifts'::regclass and conname='gifts_price_integer_check') then
    alter table public.gifts add constraint gifts_price_integer_check check (price = trunc(price));
  end if;
end;
$integer_amounts$;

alter table public.wallets
  add column if not exists coin_debt_balance bigint not null default 0
  check (coin_debt_balance >= 0);

alter table public.coin_topups
  add column if not exists debt_recovered bigint not null default 0,
  add column if not exists lot_tracking_enabled boolean not null default false,
  add column if not exists refund_reference text,
  add column if not exists refunded_at timestamptz;

alter table public.coin_topups
  drop constraint if exists coin_topups_status_check;
alter table public.coin_topups
  add constraint coin_topups_status_check
  check (status = any (array['pending','paid','failed','expired','cancelled','refunded']::text[]));

create unique index if not exists coin_topups_refund_reference_uidx
  on public.coin_topups(refund_reference)
  where refund_reference is not null;

create table if not exists public.coin_topup_refunds (
  id uuid primary key default gen_random_uuid(),
  topup_id uuid not null unique references public.coin_topups(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  refund_reference text not null unique,
  refunded_amount_xof bigint not null check (refunded_amount_xof > 0),
  coins_reversed bigint not null check (coins_reversed > 0),
  coins_recovered bigint not null check (coins_recovered >= 0),
  coins_debt_created bigint not null check (coins_debt_created >= 0),
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
alter table public.coin_topup_refunds enable row level security;
revoke all on public.coin_topup_refunds from public, anon, authenticated;
grant all on public.coin_topup_refunds to service_role;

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
  v_pack_bonus bigint := 0;
  v_purchased_net bigint := 0;
  v_pack_bonus_net bigint := 0;
  v_offer_bonus_net bigint := 0;
  v_debt_remaining bigint := 0;
  v_debt_recovered bigint := 0;
begin
  select * into v_topup
  from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id
  for update;

  if not found then return false; end if;
  if v_topup.status = 'paid' then return true; end if;
  if v_topup.status = 'refunded' then
    raise exception 'Une transaction remboursée ne peut pas être créditée.';
  end if;
  if p_provider_transaction_id is null or btrim(p_provider_transaction_id) = '' then
    raise exception 'Identifiant de transaction fournisseur manquant.';
  end if;
  if p_paid_amount_xof is distinct from v_topup.amount_xof then
    raise exception 'Montant CinetPay différent du montant attendu.';
  end if;
  if v_topup.provider_transaction_id is not null
     and v_topup.provider_transaction_id <> p_provider_transaction_id then
    raise exception 'Identifiant de transaction CinetPay incohérent.';
  end if;
  if exists (
    select 1 from public.coin_topups t
    where t.provider_transaction_id = p_provider_transaction_id
      and t.id <> v_topup.id and t.status = 'paid'
  ) then
    raise exception 'Cette transaction fournisseur a déjà été utilisée.';
  end if;

  -- Un paiement réellement confirmé après expiration d'attente reste crédité.
  -- En revanche, un paiement annulé/échoué ne reçoit aucun bonus ni cadeau.
  if v_topup.status in ('pending','expired') then
    v_pack_bonus := greatest(v_topup.bonus, 0);
  end if;

  select * into v_offer from public.recharge_offers where id = true;
  if v_topup.status in ('pending','expired')
     and v_topup.is_first_topup
     and coalesce(v_offer.is_active, false) then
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
        v_offer_bonus := least(
          greatest(v_topup.offer_bonus, 0),
          greatest(coalesce(v_offer.bonus_max_coins, 0), 0)
        );
      end if;
    end if;
  end if;

  insert into public.wallets(
    user_id, coins_balance, purchased_coins_balance, bonus_coins_balance,
    coin_debt_balance, currency
  )
  values (v_topup.user_id, 0, 0, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_topup.user_id
  for update;

  v_debt_remaining := v_wallet.coin_debt_balance;
  v_purchased_net := greatest(v_topup.coins - v_debt_remaining, 0);
  v_debt_remaining := greatest(v_debt_remaining - v_topup.coins, 0);
  v_pack_bonus_net := greatest(v_pack_bonus - v_debt_remaining, 0);
  v_debt_remaining := greatest(v_debt_remaining - v_pack_bonus, 0);
  v_offer_bonus_net := greatest(v_offer_bonus - v_debt_remaining, 0);
  v_debt_remaining := greatest(v_debt_remaining - v_offer_bonus, 0);
  v_debt_recovered := v_wallet.coin_debt_balance - v_debt_remaining;

  update public.wallets
  set coins_balance = coins_balance + v_purchased_net + v_pack_bonus_net + v_offer_bonus_net,
      purchased_coins_balance = purchased_coins_balance + v_purchased_net,
      bonus_coins_balance = bonus_coins_balance + v_pack_bonus_net + v_offer_bonus_net,
      coin_debt_balance = v_debt_remaining,
      updated_at = now()
  where id = v_wallet.id
  returning * into v_wallet;

  if v_purchased_net > 0 then
    insert into public.wallet_coin_purchase_lots(user_id, topup_id, coins_granted, coins_remaining)
    values (v_topup.user_id, v_topup.id, v_purchased_net, v_purchased_net)
    on conflict (topup_id) do nothing;
  end if;

  if v_pack_bonus_net > 0 then
    insert into public.wallet_coin_bonus_lots(user_id, topup_id, coins_granted, coins_remaining, expires_at)
    values (v_topup.user_id, v_topup.id, v_pack_bonus_net, v_pack_bonus_net, null)
    on conflict (topup_id, expires_at) do nothing;
  end if;
  if v_offer_bonus_net > 0 then
    insert into public.wallet_coin_bonus_lots(user_id, topup_id, coins_granted, coins_remaining, expires_at)
    values (
      v_topup.user_id, v_topup.id, v_offer_bonus_net, v_offer_bonus_net,
      now() + make_interval(days => greatest(coalesce(v_offer.duration_days, 0), 1))
    )
    on conflict (topup_id, expires_at) do nothing;
  end if;

  update public.coin_topups
  set status = 'paid',
      bonus = v_pack_bonus,
      offer_bonus = v_offer_bonus,
      debt_recovered = v_debt_recovered,
      lot_tracking_enabled = true,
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
      'pack_bonus', v_pack_bonus,
      'offer_bonus', v_offer_bonus,
      'debt_recovered', v_debt_recovered,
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
        now() + make_interval(hours => ((v_index - 1) * v_offer.gift_release_hours))
          + make_interval(days => v_offer.gift_validity_days)
      )
      on conflict (source_topup_id, reward_index) do nothing;
    end loop;
  end if;

  return true;
end;
$function$;

create or replace function public.reverse_coin_topup(
  p_merchant_transaction_id text,
  p_refund_reference text,
  p_refunded_amount_xof bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_topup public.coin_topups%rowtype;
  v_wallet public.wallets%rowtype;
  v_purchase_remaining bigint := 0;
  v_bonus_remaining bigint := 0;
  v_bonus_expired bigint := 0;
  v_total_credit bigint := 0;
  v_recovered bigint := 0;
  v_debt_created bigint := 0;
  v_refund public.coin_topup_refunds%rowtype;
begin
  if p_refund_reference is null or length(btrim(p_refund_reference)) < 3 then
    raise exception 'Référence de remboursement invalide.';
  end if;

  select * into v_topup
  from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id
  for update;
  if not found then raise exception 'Recharge introuvable.'; end if;

  if v_topup.status = 'refunded' then
    select * into v_refund from public.coin_topup_refunds where topup_id = v_topup.id;
    return jsonb_build_object(
      'success', true, 'already_refunded', true,
      'coins_reversed', coalesce(v_refund.coins_reversed, 0),
      'coins_recovered', coalesce(v_refund.coins_recovered, 0),
      'coins_debt_created', coalesce(v_refund.coins_debt_created, 0)
    );
  end if;
  if v_topup.status <> 'paid' then raise exception 'Seule une recharge payée peut être remboursée.'; end if;
  if v_topup.lot_tracking_enabled is not true then
    raise exception 'Cette recharge est antérieure au suivi des lots. Une vérification manuelle est nécessaire.';
  end if;
  if p_refunded_amount_xof is distinct from v_topup.amount_xof then
    raise exception 'Le remboursement doit correspondre au montant total de la recharge.';
  end if;

  select * into v_wallet
  from public.wallets
  where user_id = v_topup.user_id
  for update;
  if not found then raise exception 'Portefeuille introuvable.'; end if;

  select coalesce(sum(coins_remaining), 0)
    into v_purchase_remaining
  from public.wallet_coin_purchase_lots
  where topup_id = v_topup.id and user_id = v_topup.user_id;

  select coalesce(sum(coins_remaining), 0)
    into v_bonus_remaining
  from public.wallet_coin_bonus_lots
  where topup_id = v_topup.id and user_id = v_topup.user_id;

  select coalesce(sum(coins_expired), 0)
    into v_bonus_expired
  from public.wallet_coin_bonus_lots
  where topup_id = v_topup.id and user_id = v_topup.user_id;

  v_total_credit := v_topup.coins + v_topup.bonus + v_topup.offer_bonus;
  v_recovered := v_purchase_remaining + v_bonus_remaining;
  if v_purchase_remaining > v_wallet.purchased_coins_balance
     or v_bonus_remaining > v_wallet.bonus_coins_balance
     or v_recovered > v_wallet.coins_balance then
    raise exception 'Répartition du portefeuille incohérente : remboursement suspendu.';
  end if;
  v_debt_created := greatest(v_total_credit - v_recovered - least(v_bonus_expired, v_total_credit - v_recovered), 0);

  update public.wallet_coin_purchase_lots
  set coins_remaining = 0
  where topup_id = v_topup.id and user_id = v_topup.user_id;
  update public.wallet_coin_bonus_lots
  set coins_remaining = 0
  where topup_id = v_topup.id and user_id = v_topup.user_id;

  update public.wallets
  set coins_balance = coins_balance - v_recovered,
      purchased_coins_balance = purchased_coins_balance - v_purchase_remaining,
      bonus_coins_balance = bonus_coins_balance - v_bonus_remaining,
      coin_debt_balance = coin_debt_balance + v_debt_created,
      updated_at = now()
  where id = v_wallet.id;

  delete from public.gift_bag
  where source_topup_id = v_topup.id and sent_at is null;

  update public.coin_topups
  set status = 'refunded',
      refund_reference = p_refund_reference,
      refunded_at = now(),
      updated_at = now()
  where id = v_topup.id;

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_topup.user_id, 'coin_refund', v_topup.amount_xof, 'XOF', 'completed',
    'coin-refund:' || v_topup.id::text, 'Annulation des coins après remboursement Mobile Money',
    jsonb_build_object(
      'merchant_transaction_id', v_topup.merchant_transaction_id,
      'refund_reference', p_refund_reference,
      'coins_reversed', v_total_credit,
      'coins_recovered', v_recovered,
      'coins_debt_created', v_debt_created
    )
  );

  insert into public.coin_topup_refunds(
    topup_id, user_id, refund_reference, refunded_amount_xof,
    coins_reversed, coins_recovered, coins_debt_created
  ) values (
    v_topup.id, v_topup.user_id, p_refund_reference, v_topup.amount_xof,
    v_total_credit, v_recovered, v_debt_created
  );

  return jsonb_build_object(
    'success', true,
    'already_refunded', false,
    'coins_reversed', v_total_credit,
    'coins_recovered', v_recovered,
    'coins_debt_created', v_debt_created,
    'new_balance', v_wallet.coins_balance - v_recovered,
    'remaining_coin_debt', v_wallet.coin_debt_balance + v_debt_created
  );
end;
$function$;

revoke all on function public.confirm_coin_topup(text,text,bigint) from public, anon, authenticated;
grant execute on function public.confirm_coin_topup(text,text,bigint) to service_role;
revoke all on function public.reverse_coin_topup(text,text,bigint) from public, anon, authenticated;
grant execute on function public.reverse_coin_topup(text,text,bigint) to service_role;

commit;
