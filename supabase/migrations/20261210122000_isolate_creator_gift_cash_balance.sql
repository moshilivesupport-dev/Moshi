-- Keep gift-derived cash separate from any other XOF wallet funds.
begin;

alter table public.wallets
  add column if not exists creator_gift_balance_xof bigint not null default 0
  check (creator_gift_balance_xof >= 0);

update public.wallets w
set creator_gift_balance_xof = least(
  w.balance,
  greatest(
    coalesce((
      select sum(e.creator_share_xof)::bigint
      from public.creator_gift_earnings e
      where e.creator_id = w.user_id
    ), 0)
    - coalesce((
      select sum(t.amount)::bigint
      from public.wallet_transactions t
      where t.user_id = w.user_id
        and t.type = 'gift_conversion_out'
        and t.currency = 'XOF'
        and t.status = 'completed'
    ), 0)
    - coalesce((
      select sum(x.amount)::bigint
      from public.withdrawals x
      where x.user_id = w.user_id
        and x.reference like 'creator-withdrawal:%'
        and x.status in ('pending', 'approved', 'paid')
    ), 0),
    0
  )
);

create or replace function app_private.credit_creator_live_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_creator_id uuid;
  v_gross_xof numeric(20,6);
  v_creator_share bigint;
  v_wallet_id uuid;
  v_tx_id uuid;
begin
  select coalesce(new.recipient_id, l.host_id)
    into v_creator_id
  from public.lives l
  where l.id = new.live_id;

  if v_creator_id is null then
    raise exception 'Impossible de déterminer le créateur destinataire du cadeau.';
  end if;

  v_gross_xof := new.total_price::numeric * 750::numeric / 1000::numeric;

  insert into public.creator_gift_earnings (
    live_gift_id, creator_id, sender_id, coins_spent,
    gross_value_xof, creator_share_xof, moshi_share_xof,
    conversion_coins, conversion_xof, creator_percent, moshi_percent
  ) values (
    new.id, v_creator_id, new.sender_id, new.total_price,
    v_gross_xof, round(v_gross_xof * 45::numeric / 100::numeric),
    round(v_gross_xof * 55::numeric / 100::numeric),
    1000, 750, 45.00, 55.00
  )
  on conflict (live_gift_id) do nothing;

  select round(e.creator_share_xof)::bigint
    into v_creator_share
  from public.creator_gift_earnings e
  where e.live_gift_id = new.id;

  if v_creator_share is null then
    raise exception 'Le gain du créateur n''a pas pu être calculé.';
  end if;

  insert into public.wallets (user_id, balance, creator_gift_balance_xof, currency)
  values (v_creator_id, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select w.id into v_wallet_id
  from public.wallets w
  where w.user_id = v_creator_id
  for update;

  insert into public.wallet_transactions (
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet_id, v_creator_id, 'gift_earning', v_creator_share, 'XOF',
    'completed', 'live-gift-earning:' || new.id::text,
    'Part créateur (45 %) du cadeau reçu pendant un live',
    jsonb_build_object('live_gift_id', new.id, 'coins_spent', new.total_price, 'creator_percent', 45)
  )
  on conflict (reference) do nothing
  returning id into v_tx_id;

  if v_tx_id is not null then
    update public.wallets
      set balance = balance + v_creator_share,
          creator_gift_balance_xof = creator_gift_balance_xof + v_creator_share,
          updated_at = now()
    where id = v_wallet_id;
  end if;

  return new;
end;
$function$;

create or replace function app_private.convert_creator_gift_balance_to_coins(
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

  insert into public.wallets(user_id, balance, creator_gift_balance_xof, coins_balance, earned_coins_balance, currency)
  values (v_user_id, 0, 0, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_user_id
  for update;

  if v_wallet.creator_gift_balance_xof < p_amount_xof or v_wallet.balance < p_amount_xof then
    raise exception 'Solde de cadeaux disponibles insuffisant.';
  end if;

  update public.wallets
  set balance = balance - p_amount_xof,
      creator_gift_balance_xof = creator_gift_balance_xof - p_amount_xof,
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

  return jsonb_build_object('success', true, 'already_processed', false, 'amount_xof', p_amount_xof, 'coins_credited', v_coins);
end;
$function$;

create or replace function app_private.request_creator_withdrawal(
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
  if length(v_phone) < 8 or length(v_phone) > 15 then raise exception 'Numéro Mobile Money invalide.'; end if;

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
  if p_amount_xof < v_minimum then raise exception 'Le retrait minimum est de % FCFA.', v_minimum; end if;

  select * into v_limit
  from public.payment_limits
  where operator = p_method and is_active = true;
  if not found then raise exception 'Cet opérateur Mobile Money est temporairement indisponible.'; end if;
  if p_amount_xof > v_limit.max_transaction_fcfa then raise exception 'Le montant dépasse la limite de transaction de cet opérateur.'; end if;

  select coalesce(sum(w.amount), 0)::bigint into v_daily_total
  from public.withdrawals w
  where w.user_id = v_user_id
    and w.method = p_method
    and w.created_at >= date_trunc('day', now())
    and w.status in ('pending', 'approved', 'paid');
  if v_daily_total + p_amount_xof > v_limit.max_daily_fcfa then
    raise exception 'La limite quotidienne de retrait pour cet opérateur serait dépassée.';
  end if;

  insert into public.wallets(user_id, balance, creator_gift_balance_xof, currency)
  values (v_user_id, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_user_id
  for update;

  if v_wallet.creator_gift_balance_xof < p_amount_xof or v_wallet.balance < p_amount_xof then
    raise exception 'Solde retirable insuffisant.';
  end if;

  v_withdrawal_id := gen_random_uuid();
  v_reference := 'creator-withdrawal:' || v_withdrawal_id::text;

  update public.wallets
  set balance = balance - p_amount_xof,
      creator_gift_balance_xof = creator_gift_balance_xof - p_amount_xof,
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
begin
  if p_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = p_admin_id
  ) then
    raise exception 'Action réservée à l''administration Moshi.';
  end if;
  if p_new_status is null or p_new_status not in ('approved', 'rejected', 'paid') then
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
    insert into public.wallets(user_id, balance, creator_gift_balance_xof, currency)
    values (v_withdrawal.user_id, 0, 0, 'XOF')
    on conflict (user_id) do nothing;

    select * into v_wallet
    from public.wallets
    where user_id = v_withdrawal.user_id
    for update;

    update public.wallets
    set balance = balance + round(v_withdrawal.amount)::bigint,
        creator_gift_balance_xof = creator_gift_balance_xof + round(v_withdrawal.amount)::bigint,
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

commit;