-- Transactional integration check for the Part 3 top-up confirmation path.
-- Uses a synthetic provider reference and rolls back every test row and wallet mutation.
begin;

do $$
declare
  v_user_id uuid;
  v_pack_id uuid;
  v_topup_id uuid;
  v_reference text := 'MOSHI-PART3-TEST-' || gen_random_uuid()::text;
  v_provider text := 'MOSHI-TEST-PROVIDER-' || gen_random_uuid()::text;
  v_before bigint := 0;
  v_after bigint := 0;
  v_ledger_count integer := 0;
  v_bag_count integer := 0;
begin
  select u.id into v_user_id
  from auth.users u
  where not exists (
    select 1 from public.recharge_offer_claims c where c.user_id = u.id
  )
  order by u.created_at
  limit 1;

  if v_user_id is null then
    raise exception 'Part 3 test needs a user without a first-recharge claim.';
  end if;

  select id into v_pack_id
  from public.coin_packs
  where is_active and coins = 1000
  limit 1;

  if v_pack_id is null then
    raise exception 'The active 1,000-coin pack is missing.';
  end if;

  select coalesce(coins_balance, 0) into v_before
  from public.wallets
  where user_id = v_user_id;
  v_before := coalesce(v_before, 0);

  insert into public.coin_topups(
    user_id, pack_id, coins, bonus, offer_bonus, is_first_topup,
    amount_xof, currency, status, merchant_transaction_id, operator, country_code
  ) values (
    v_user_id, v_pack_id, 1000, 0, 200, true,
    750, 'XOF', 'pending', v_reference, 'TMONEY_TG', 'TG'
  ) returning id into v_topup_id;

  if public.confirm_coin_topup(v_reference, v_provider, 750) is distinct from true then
    raise exception 'Confirmation function returned false.';
  end if;

  select coins_balance into v_after
  from public.wallets
  where user_id = v_user_id;

  if coalesce(v_after, 0) <> v_before + 1200 then
    raise exception 'Wallet credit mismatch. Expected %, got %.', v_before + 1200, v_after;
  end if;

  select count(*) into v_ledger_count
  from public.wallet_transactions
  where reference = 'coin-topup:' || v_topup_id::text
    and wallet_id = (select id from public.wallets where user_id = v_user_id)
    and amount = 750 and currency = 'XOF' and status = 'completed';

  if v_ledger_count <> 1 then
    raise exception 'Wallet ledger entry missing or duplicated.';
  end if;

  select count(*) into v_bag_count
  from public.gift_bag
  where user_id = v_user_id and source_topup_id = v_topup_id;

  if v_bag_count <> 3 then
    raise exception 'Expected 3 first-recharge gifts in the bag, got %.', v_bag_count;
  end if;

  if public.confirm_coin_topup(v_reference, v_provider, 750) is distinct from true then
    raise exception 'Idempotent confirmation did not return true.';
  end if;

  select coins_balance into v_after
  from public.wallets
  where user_id = v_user_id;

  select count(*) into v_ledger_count
  from public.wallet_transactions
  where reference = 'coin-topup:' || v_topup_id::text;

  select count(*) into v_bag_count
  from public.gift_bag
  where user_id = v_user_id and source_topup_id = v_topup_id;

  if coalesce(v_after, 0) <> v_before + 1200 or v_ledger_count <> 1 or v_bag_count <> 3 then
    raise exception 'Idempotency check failed: wallet %, ledger %, gift bag %.', v_after, v_ledger_count, v_bag_count;
  end if;
end;
$$;

rollback;
