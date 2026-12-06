-- Roll back the first-recharge claim serialization while retaining the wallet-row capture fix.
-- This restores the prior first-recharge award flow. Do not use after concurrent first recharges
-- have been processed unless the resulting claims have been reconciled.

create or replace function public.confirm_coin_topup(
  p_merchant_transaction_id text,
  p_provider_transaction_id text,
  p_paid_amount_xof bigint
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topup public.coin_topups%rowtype;
  v_wallet public.wallets%rowtype;
  v_offer public.recharge_offers%rowtype;
  v_gift_id uuid;
  v_index integer := 0;
begin
  select * into v_topup from public.coin_topups
  where merchant_transaction_id = p_merchant_transaction_id for update;
  if not found then return false; end if;
  if v_topup.status = 'paid' then return true; end if;
  if p_paid_amount_xof is distinct from v_topup.amount_xof then
    raise exception 'Montant CinetPay différent du montant attendu.';
  end if;
  if v_topup.provider_transaction_id is not null
     and v_topup.provider_transaction_id <> p_provider_transaction_id then
    raise exception 'Identifiant de transaction CinetPay incohérent.';
  end if;
  if exists(select 1 from public.coin_topups t where t.provider_transaction_id=p_provider_transaction_id and t.id<>v_topup.id and t.status='paid') then
    raise exception 'Cette transaction fournisseur a déjà été utilisée.';
  end if;

  insert into public.wallets(user_id,coins_balance,currency)
  values(v_topup.user_id,v_topup.coins+v_topup.bonus+v_topup.offer_bonus,'XOF')
  on conflict(user_id) do update
    set coins_balance=public.wallets.coins_balance+excluded.coins_balance,updated_at=now()
  returning * into v_wallet;

  update public.coin_topups set status='paid',provider_transaction_id=p_provider_transaction_id,
    payment_method=coalesce(payment_method,'CinetPay Mobile Money'),
    confirmed_at=now(),updated_at=now()
  where id=v_topup.id;

  insert into public.wallet_transactions(
    wallet_id,user_id,type,amount,currency,status,reference,description,metadata
  ) values (
    v_wallet.id,v_topup.user_id,'coin_topup',v_topup.amount_xof,'XOF','completed',
    'coin-topup:' || v_topup.id::text,
    'Recharge de coins Moshi',
    jsonb_build_object(
      'coins',v_topup.coins,'pack_bonus',v_topup.bonus,'offer_bonus',v_topup.offer_bonus,
      'operator',v_topup.operator,'merchant_transaction_id',v_topup.merchant_transaction_id,
      'provider_transaction_id',p_provider_transaction_id
    )
  );

  if v_topup.is_first_topup then
    insert into public.recharge_offer_claims(user_id,topup_id) values(v_topup.user_id,v_topup.id)
    on conflict(user_id) do nothing;
    if found then
      select * into v_offer from public.recharge_offers where id=true;
      if v_offer.is_active and v_offer.gift_count>0 then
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
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.confirm_coin_topup(text, text, bigint) from public, anon, authenticated;
grant execute on function public.confirm_coin_topup(text, text, bigint) to service_role;
