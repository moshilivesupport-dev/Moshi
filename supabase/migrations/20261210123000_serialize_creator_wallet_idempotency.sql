begin;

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

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':creator-gift-convert:' || p_request_id::text, 0));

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
    return jsonb_build_object('success', true, 'already_processed', true, 'amount_xof', p_amount_xof, 'coins_credited', (v_existing->>'coins_credited')::bigint);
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

  select * into v_wallet from public.wallets where user_id = v_user_id for update;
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

  insert into public.wallet_transactions(wallet_id,user_id,type,amount,currency,status,reference,description,metadata)
  values (v_wallet.id,v_user_id,'gift_conversion_out',p_amount_xof,'XOF','completed',v_out_reference,
    'Conversion des revenus de cadeaux en coins',
    jsonb_build_object('request_id',p_request_id,'amount_xof',p_amount_xof,'coins_credited',v_coins));

  insert into public.wallet_transactions(wallet_id,user_id,type,amount,currency,status,reference,description,metadata)
  values (v_wallet.id,v_user_id,'gift_conversion_in',v_coins,'COIN','completed',v_in_reference,
    'Coins obtenus par conversion des cadeaux reçus',
    jsonb_build_object('request_id',p_request_id,'amount_xof',p_amount_xof,'coins_credited',v_coins));

  return jsonb_build_object('success',true,'already_processed',false,'amount_xof',p_amount_xof,'coins_credited',v_coins);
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

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':creator-withdrawal:' || p_request_id::text, 0));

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
    return jsonb_build_object('success',true,'already_processed',true,'withdrawal_id',v_existing.id,'status',v_existing.status);
  end if;

  select s.min_withdrawal_xof into v_minimum from public.creator_payout_settings s where s.id = true;
  v_minimum := coalesce(v_minimum, 750);
  if p_amount_xof < v_minimum then raise exception 'Le retrait minimum est de % FCFA.', v_minimum; end if;

  select * into v_limit from public.payment_limits where operator = p_method and is_active = true;
  if not found then raise exception 'Cet opérateur Mobile Money est temporairement indisponible.'; end if;
  if p_amount_xof > v_limit.max_transaction_fcfa then raise exception 'Le montant dépasse la limite de transaction de cet opérateur.'; end if;

  select coalesce(sum(w.amount), 0)::bigint into v_daily_total
  from public.withdrawals w
  where w.user_id = v_user_id and w.method = p_method
    and w.created_at >= date_trunc('day', now())
    and w.status in ('pending', 'approved', 'paid');
  if v_daily_total + p_amount_xof > v_limit.max_daily_fcfa then
    raise exception 'La limite quotidienne de retrait pour cet opérateur serait dépassée.';
  end if;

  insert into public.wallets(user_id,balance,creator_gift_balance_xof,currency)
  values(v_user_id,0,0,'XOF') on conflict(user_id) do nothing;

  select * into v_wallet from public.wallets where user_id = v_user_id for update;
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

  insert into public.withdrawals(id,user_id,amount,currency,method,destination,status,reference,request_id)
  values(v_withdrawal_id,v_user_id,p_amount_xof,'XOF',p_method,
    jsonb_build_object('phone',v_phone,'operator',p_method,'country','TG'),
    'pending',v_reference,p_request_id);

  insert into public.wallet_transactions(wallet_id,user_id,type,amount,currency,status,reference,description,metadata)
  values(v_wallet.id,v_user_id,'withdrawal_request',p_amount_xof,'XOF','pending',
    'creator-withdrawal-request:' || v_withdrawal_id::text,
    'Demande de retrait Mobile Money des revenus de cadeaux',
    jsonb_build_object('withdrawal_id',v_withdrawal_id,'operator',p_method,'phone',v_phone));

  return jsonb_build_object('success',true,'already_processed',false,'withdrawal_id',v_withdrawal_id,'status','pending');
end;
$function$;

commit;