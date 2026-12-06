-- Retour arrière du système de remboursement/reprise des coins.
begin;

do $rollback_guard$
begin
  if exists (select 1 from public.coin_topup_refunds) then
    raise exception 'Rollback refusé : des remboursements sont enregistrés. Réconciliation manuelle nécessaire.';
  end if;
  if exists (select 1 from public.wallets where coin_debt_balance <> 0) then
    raise exception 'Rollback refusé : des dettes de coins restent à récupérer.';
  end if;
  if exists (select 1 from public.coin_topups where status = 'refunded') then
    raise exception 'Rollback refusé : des recharges ont le statut refunded.';
  end if;
end;
$rollback_guard$;

alter table public.coin_packs drop constraint if exists coin_packs_price_fcfa_integer_check;
alter table public.gifts drop constraint if exists gifts_price_integer_check;

drop function if exists public.reverse_coin_topup(text,text,bigint);
drop table if exists public.coin_topup_refunds;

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
begin
  select * into v_topup from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id for update;
  if not found then return false; end if;
  if v_topup.status = 'paid' then return true; end if;
  if v_topup.status = 'refunded' then raise exception 'Une transaction remboursée ne peut pas être créditée.'; end if;
  if p_provider_transaction_id is null or btrim(p_provider_transaction_id) = '' then raise exception 'Identifiant de transaction fournisseur manquant.'; end if;
  if p_paid_amount_xof is distinct from v_topup.amount_xof then raise exception 'Montant CinetPay différent du montant attendu.'; end if;
  if v_topup.provider_transaction_id is not null and v_topup.provider_transaction_id <> p_provider_transaction_id then raise exception 'Identifiant de transaction CinetPay incohérent.'; end if;
  if exists (select 1 from public.coin_topups t where t.provider_transaction_id = p_provider_transaction_id and t.id <> v_topup.id and t.status = 'paid') then raise exception 'Cette transaction fournisseur a déjà été utilisée.'; end if;

  if v_topup.status in ('pending','expired') then v_pack_bonus := greatest(v_topup.bonus,0); end if;
  select * into v_offer from public.recharge_offers where id = true;
  if v_topup.status in ('pending','expired') and v_topup.is_first_topup and coalesce(v_offer.is_active,false) then
    insert into public.recharge_offer_claims(user_id,topup_id) values(v_topup.user_id,v_topup.id)
    on conflict(user_id) do nothing;
    get diagnostics v_claim_rows = row_count;
    if v_claim_rows = 1 and v_topup.payer_phone_hash is not null then
      insert into public.recharge_offer_phone_claims(phone_hash,user_id,topup_id)
      values(v_topup.payer_phone_hash,v_topup.user_id,v_topup.id)
      on conflict do nothing;
      get diagnostics v_phone_claim_rows = row_count;
      if v_phone_claim_rows = 1 then
        v_offer_bonus := least(greatest(v_topup.offer_bonus,0),greatest(coalesce(v_offer.bonus_max_coins,0),0));
      end if;
    end if;
  end if;

  insert into public.wallets(user_id,coins_balance,purchased_coins_balance,bonus_coins_balance,currency)
  values(v_topup.user_id,0,0,0,'XOF') on conflict(user_id) do nothing;
  select * into v_wallet from public.wallets where user_id=v_topup.user_id for update;

  update public.wallets
  set coins_balance=coins_balance+v_topup.coins+v_pack_bonus+v_offer_bonus,
      purchased_coins_balance=purchased_coins_balance+v_topup.coins,
      bonus_coins_balance=bonus_coins_balance+v_pack_bonus+v_offer_bonus,
      updated_at=now()
  where id=v_wallet.id returning * into v_wallet;

  insert into public.wallet_coin_purchase_lots(user_id,topup_id,coins_granted,coins_remaining)
  values(v_topup.user_id,v_topup.id,v_topup.coins,v_topup.coins)
  on conflict(topup_id) do nothing;
  if v_pack_bonus>0 then
    insert into public.wallet_coin_bonus_lots(user_id,topup_id,coins_granted,coins_remaining,expires_at)
    values(v_topup.user_id,v_topup.id,v_pack_bonus,v_pack_bonus,null)
    on conflict(topup_id,expires_at) do nothing;
  end if;
  if v_offer_bonus>0 then
    insert into public.wallet_coin_bonus_lots(user_id,topup_id,coins_granted,coins_remaining,expires_at)
    values(v_topup.user_id,v_topup.id,v_offer_bonus,v_offer_bonus,now()+make_interval(days=>greatest(coalesce(v_offer.duration_days,0),1)))
    on conflict(topup_id,expires_at) do nothing;
  end if;

  update public.coin_topups
  set status='paid', bonus=v_pack_bonus, offer_bonus=v_offer_bonus,
      provider_transaction_id=p_provider_transaction_id,
      payment_method=coalesce(payment_method,'CinetPay Mobile Money'),
      confirmed_at=now(), updated_at=now()
  where id=v_topup.id;

  insert into public.wallet_transactions(wallet_id,user_id,type,amount,currency,status,reference,description,metadata)
  values(v_wallet.id,v_topup.user_id,'coin_topup',v_topup.amount_xof,'XOF','completed',
    'coin-topup:'||v_topup.id::text,'Recharge de coins Moshi',
    jsonb_build_object('coins',v_topup.coins,'pack_bonus',v_pack_bonus,'offer_bonus',v_offer_bonus,
      'operator',v_topup.operator,'merchant_transaction_id',v_topup.merchant_transaction_id,
      'provider_transaction_id',p_provider_transaction_id));

  if v_claim_rows=1 and v_phone_claim_rows=1 and v_offer.gift_count>0 then
    foreach v_gift_id in array coalesce(v_offer.gift_ids,'{}'::uuid[]) loop
      v_index:=v_index+1;
      exit when v_index>v_offer.gift_count;
      insert into public.gift_bag(user_id,gift_id,source_topup_id,reward_index,unlock_at,expires_at)
      values(v_topup.user_id,v_gift_id,v_topup.id,v_index,
        now()+make_interval(hours=>((v_index-1)*v_offer.gift_release_hours)),
        now()+make_interval(hours=>((v_index-1)*v_offer.gift_release_hours))+make_interval(days=>v_offer.gift_validity_days))
      on conflict(source_topup_id,reward_index) do nothing;
    end loop;
  end if;
  return true;
end;
$function$;
revoke all on function public.confirm_coin_topup(text,text,bigint) from public, anon, authenticated;
grant execute on function public.confirm_coin_topup(text,text,bigint) to service_role;

alter table public.coin_topups
  drop constraint if exists coin_topups_status_check;
alter table public.coin_topups
  add constraint coin_topups_status_check
  check (status = any (array['pending','paid','failed','expired','cancelled']::text[]));

drop index if exists public.coin_topups_refund_reference_uidx;
alter table public.coin_topups
  drop column if exists debt_recovered,
  drop column if exists lot_tracking_enabled,
  drop column if exists refund_reference,
  drop column if exists refunded_at;
alter table public.wallets drop column if exists coin_debt_balance;

commit;
