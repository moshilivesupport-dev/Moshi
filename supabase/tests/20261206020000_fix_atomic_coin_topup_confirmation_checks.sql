-- Transactional integration check for the Part 3 top-up confirmation path.
-- Uses synthetic provider references and rolls back every test row and wallet mutation.
begin;

do $$
declare
  v_user_id uuid;
  v_pack_id uuid;
  v_topup_a uuid;
  v_topup_b uuid;
  v_reference_a text := 'MOSHI-PART3-TEST-A-' || gen_random_uuid()::text;
  v_reference_b text := 'MOSHI-PART3-TEST-B-' || gen_random_uuid()::text;
  v_provider_a text := 'MOSHI-TEST-PROVIDER-A-' || gen_random_uuid()::text;
  v_provider_b text := 'MOSHI-TEST-PROVIDER-B-' || gen_random_uuid()::text;
  v_before bigint := 0;
  v_after bigint := 0;
  v_ledger_count integer := 0;
  v_bag_count integer := 0;
  v_claim_count integer := 0;
  v_second_offer_bonus bigint := 0;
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
    750, 'XOF', 'pending', v_reference_a, 'TMONEY_TG', 'TG'
  ) returning id into v_topup_a;

  -- A cancelled request can still be paid late by the provider and must be credited once.
  insert into public.coin_topups(
    user_id, pack_id, coins, bonus, offer_bonus, is_first_topup,
    amount_xof, currency, status, merchant_transaction_id, operator, country_code
  ) values (
    v_user_id, v_pack_id, 1000, 0, 200, true,
    750, 'XOF', 'cancelled', v_reference_b, 'TMONEY_TG', 'TG'
  ) returning id into v_topup_b;

  if public.confirm_coin_topup(v_reference_a, v_provider_a, 750) is distinct from true then
    raise exception 'First confirmation returned false.';
  end if;
  if public.confirm_coin_topup(v_reference_b, v_provider_b, 750) is distinct from true then
    raise exception 'Late payment confirmation returned false.';
  end if;

  select coins_balance into v_after
  from public.wallets
  where user_id = v_user_id;

  -- One 20% first-recharge bonus only: 1,200 + 1,000 coins.
  if coalesce(v_after, 0) <> v_before + 2200 then
    raise exception 'Wallet credit mismatch. Expected %, got %.', v_before + 2200, v_after;
  end if;

  select offer_bonus into v_second_offer_bonus
  from public.coin_topups where id = v_topup_b;
  if v_second_offer_bonus <> 0 then
    raise exception 'The first-recharge bonus was applied more than once.';
  end if;

  select count(*) into v_ledger_count
  from public.wallet_transactions
  where reference in ('coin-topup:' || v_topup_a::text, 'coin-topup:' || v_topup_b::text)
    and wallet_id = (select id from public.wallets where user_id = v_user_id)
    and amount = 750 and currency = 'XOF' and status = 'completed';
  if v_ledger_count <> 2 then
    raise exception 'Expected exactly two wallet ledger rows, got %.', v_ledger_count;
  end if;

  select count(*) into v_bag_count
  from public.gift_bag
  where user_id = v_user_id and source_topup_id in (v_topup_a, v_topup_b);
  if v_bag_count <> 3 then
    raise exception 'Expected 3 first-recharge gifts only once, got %.', v_bag_count;
  end if;

  select count(*) into v_claim_count
  from public.recharge_offer_claims where user_id = v_user_id;
  if v_claim_count <> 1 then
    raise exception 'Expected one first-recharge claim, got %.', v_claim_count;
  end if;

  -- Repeated confirmations must not credit the wallet or ledger again.
  perform public.confirm_coin_topup(v_reference_a, v_provider_a, 750);
  perform public.confirm_coin_topup(v_reference_b, v_provider_b, 750);

  select coins_balance into v_after
  from public.wallets where user_id = v_user_id;
  select count(*) into v_ledger_count
  from public.wallet_transactions
  where reference in ('coin-topup:' || v_topup_a::text, 'coin-topup:' || v_topup_b::text);
  select count(*) into v_bag_count
  from public.gift_bag
  where user_id = v_user_id and source_topup_id in (v_topup_a, v_topup_b);

  if coalesce(v_after, 0) <> v_before + 2200
     or v_ledger_count <> 2
     or v_bag_count <> 3 then
    raise exception 'Idempotency check failed: wallet %, ledger %, gift bag %.',
      v_after, v_ledger_count, v_bag_count;
  end if;
end;
$$;

rollback;
