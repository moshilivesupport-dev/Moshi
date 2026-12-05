-- Read-only/transaction-rolled-back verification for 20261205230000_coin_economy_part1.sql.
-- Run only AFTER the migration has been applied in the SQL Editor.
begin;

do $$
declare
  v_user_id uuid;
  v_gift_id uuid;
  v_message text;
  v_test_reference text;
begin
  if not exists (select 1 from public.coin_economy_config where id=true and coin_value_numerator=3 and coin_value_denominator=4 and min_purchase_fcfa=750 and min_purchase_coins=1000 and large_purchase_confirmation_coins=50000) then
    raise exception 'ÉCHEC: la configuration de valeur/minimum/seuil des coins est incorrecte.';
  end if;
  if public.moshi_coin_price_fcfa(1000) <> 750 then
    raise exception 'ÉCHEC: 1 000 coins doit coûter 750 FCFA.';
  end if;
  if public.moshi_coin_price_fcfa(500000) <> 375000 then
    raise exception 'ÉCHEC: 500 000 coins doit coûter 375 000 FCFA.';
  end if;
  if public.moshi_coin_price_fcfa(1001) <> 751 then
    raise exception 'ÉCHEC: 1 001 coins doit coûter 751 FCFA.';
  end if;

  if (select array_agg(coins order by coins) from public.coin_packs where is_active) <> array[1000,2000,5000,10000,20000,50000,100000,200000,500000]::bigint[] then
    raise exception 'ÉCHEC: les 9 paquets actifs ne correspondent pas à la grille demandée.';
  end if;
  if not exists (select 1 from public.coin_packs where is_active and coins=1000 and tag='Populaire' and is_popular)
     or not exists (select 1 from public.coin_packs where is_active and coins=50000 and tag='Meilleure valeur') then
    raise exception 'ÉCHEC: les étiquettes des paquets ne sont pas correctes.';
  end if;
  if exists (
    select 1 from public.coin_packs
    where is_active and price_fcfa <> public.moshi_coin_price_fcfa(coins)
  ) then
    raise exception 'ÉCHEC: un prix de paquet ne correspond pas à la formule.';
  end if;
  if exists (
    select 1 from public.coin_packs
    where is_active and coins in (100,200,300,500,600,2500,25000)
  ) then
    raise exception 'ÉCHEC: un ancien petit paquet interdit est encore actif.';
  end if;

  if (select count(*) from public.gift_tiers) <> 3
     or not exists (select 1 from public.gift_tiers where id='popular' and price_min=10 and price_max=5000 and type_animation='banner')
     or not exists (select 1 from public.gift_tiers where id='premium' and price_min=5001 and price_max=50000 and type_animation='overlay')
     or not exists (select 1 from public.gift_tiers where id='elite' and price_min=50001 and price_max=500000 and type_animation='fullscreen')
     or exists (select 1 from public.gifts where is_active = true and (coin_tier is null or animation_tier is null))
     or exists (select 1 from (select price_min, lag(price_max) over (order by sort_order) as previous_max from public.gift_tiers) x where previous_max is not null and price_min <> previous_max + 1) then
    raise exception 'ÉCHEC: paliers cadeaux absents ou cadeaux non classés.';
  end if;
  if (select count(*) from public.gifts where is_active = true) <> 242 then
    raise exception 'ÉCHEC: le catalogue doit contenir exactement 242 cadeaux actifs.';
  end if;
  if (select count(*) from public.gifts where is_active is distinct from true) <> 7
     or exists (select 1 from public.gifts where id in ('c9adee59-d7a9-4e9d-827a-2e57b0cff089','53e19cd6-e45a-49cf-94cb-a6a358962046','103bc452-92cf-4b7f-bde2-3f4887b74b2d','fb9de9b3-bc55-403b-86b6-ad12fd7e974f','2eee99fc-c00c-486c-8b20-ff14e024eadf','592d4b17-2875-4f61-9b91-9996e8fc1af3','508ff3db-18d8-4817-abee-d76cdc2db20e') and is_active is distinct from false) then
    raise exception 'ÉCHEC: les 7 anciens cadeaux doivent rester désactivés et exclus du catalogue.';
  end if;
  if exists (select 1 from public.gifts where is_active = true and price in (40000,75000,350000)) then
    raise exception 'ÉCHEC: un ancien prix cadeau qui devait être remplacé est encore présent.';
  end if;
  if exists (select 1 from public.gifts where is_active = true and price not in (10,20,50,100,200,500,1000,2000,5000,6000,8000,10000,15000,20000,30000,50000,80000,100000,150000,200000,300000,500000)) then
    raise exception 'ÉCHEC: un prix cadeau ne correspond pas à la grille approuvée.';
  end if;
  if exists (
    select 1 from public.gifts g
    where g.is_active = true
      and not exists (
      select 1 from public.gift_tiers t
      where g.price between t.price_min and t.price_max
    )
  ) then
    raise exception 'ÉCHEC: un cadeau est hors des fourchettes.';
  end if;
  if exists (select 1 from public.live_gifts where price_at_send is null or price_at_send <> unit_price) then
    raise exception 'ÉCHEC: prix historique de cadeau absent ou différent du prix enregistré à l’envoi.';
  end if;

  select id into v_gift_id from public.gifts where is_active = true order by sort_order limit 1;
  begin
    update public.gifts set price = 500001 where id = v_gift_id;
    raise exception 'TEST_FAIL_OUT_OF_TIER_ACCEPTED';
  exception when others then
    get stacked diagnostics v_message = message_text;
    if v_message = 'TEST_FAIL_OUT_OF_TIER_ACCEPTED' then raise; end if;
    if position('hors des paliers' in lower(v_message)) = 0 then
      raise exception 'ÉCHEC: prix hors palier refusé pour une raison inattendue : %', v_message;
    end if;
  end;

  select u.id into v_user_id
  from auth.users u
  where not exists (select 1 from public.coin_topups t where t.user_id = u.id)
  limit 1;
  if v_user_id is null then
    raise exception 'Test des refus non exécuté : aucun utilisateur sans recharge existante disponible.';
  end if;

  -- 999 coins must be refused, even if the FCFA amount is 750.
  begin
    v_test_reference := 'PART1-TEST-999-' || gen_random_uuid()::text;
    insert into public.coin_topups
      (user_id, pack_id, custom_coins, coins, amount_xof, status, merchant_transaction_id, operator, country_code)
    values
      (v_user_id, null, 999, 999, 750, 'pending', v_test_reference, 'TMONEY_TG', 'TG');
    raise exception 'TEST_FAIL_999_COINS_ACCEPTED';
  exception when others then
    get stacked diagnostics v_message = message_text;
    if v_message = 'TEST_FAIL_999_COINS_ACCEPTED' then raise; end if;
    if position('minimum' in lower(v_message)) = 0 then
      raise exception 'ÉCHEC: refus 999 coins inattendu : %', v_message;
    end if;
  end;

  -- 749 FCFA must be refused, even with 1 000 coins.
  begin
    v_test_reference := 'PART1-TEST-749-' || gen_random_uuid()::text;
    insert into public.coin_topups
      (user_id, pack_id, custom_coins, coins, amount_xof, status, merchant_transaction_id, operator, country_code)
    values
      (v_user_id, null, 1000, 1000, 749, 'pending', v_test_reference, 'TMONEY_TG', 'TG');
    raise exception 'TEST_FAIL_749_FCFA_ACCEPTED';
  exception when others then
    get stacked diagnostics v_message = message_text;
    if v_message = 'TEST_FAIL_749_FCFA_ACCEPTED' then raise; end if;
    if position('minimum' in lower(v_message)) = 0 then
      raise exception 'ÉCHEC: refus 749 FCFA inattendu : %', v_message;
    end if;
  end;

  -- 1 001 coins / 751 FCFA must pass validation; the test insert is rolled back.
  begin
    v_test_reference := 'PART1-TEST-1001-' || gen_random_uuid()::text;
    insert into public.coin_topups
      (user_id, pack_id, custom_coins, coins, amount_xof, status, merchant_transaction_id, operator, country_code)
    values
      (v_user_id, null, 1001, 1001, 751, 'pending', v_test_reference, 'TMONEY_TG', 'TG');
    raise exception 'TEST_ROLLBACK_VALID_1001';
  exception when others then
    get stacked diagnostics v_message = message_text;
    if v_message <> 'TEST_ROLLBACK_VALID_1001' then
      raise exception 'ÉCHEC: 1 001 coins / 751 FCFA a été refusé : %', v_message;
    end if;
  end;
end;
$$;

rollback;
