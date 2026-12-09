-- Credit creator's 45% gift share to the XOF wallet exactly once.
-- Backfill historical gift earnings that were recorded without a wallet credit.
begin;

create or replace function app_private.credit_creator_live_gift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  insert into public.wallets (user_id, balance, currency)
  values (v_creator_id, 0, 'XOF')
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
      set balance = balance + v_creator_share, updated_at = now()
    where id = v_wallet_id;
  end if;

  return new;
end;
$$;

revoke all on function app_private.credit_creator_live_gift() from public, anon, authenticated;

drop trigger if exists credit_creator_live_gift_after_insert on public.live_gifts;
create trigger credit_creator_live_gift_after_insert
  after insert on public.live_gifts
  for each row execute function app_private.credit_creator_live_gift();

do $$
declare
  e record;
  v_wallet_id uuid;
  v_tx_id uuid;
  v_amount bigint;
begin
  for e in
    select cge.*
    from public.creator_gift_earnings cge
    order by cge.created_at, cge.id
  loop
    v_amount := round(e.creator_share_xof)::bigint;

    insert into public.wallets (user_id, balance, currency)
    values (e.creator_id, 0, 'XOF')
    on conflict (user_id) do nothing;

    select w.id into v_wallet_id
    from public.wallets w
    where w.user_id = e.creator_id
    for update;

    insert into public.wallet_transactions (
      wallet_id, user_id, type, amount, currency, status, reference, description, metadata
    ) values (
      v_wallet_id, e.creator_id, 'gift_earning', v_amount, 'XOF',
      'completed', 'live-gift-earning:' || e.live_gift_id::text,
      'Part créateur (45 %) du cadeau reçu pendant un live',
      jsonb_build_object('live_gift_id', e.live_gift_id, 'coins_spent', e.coins_spent, 'creator_percent', 45)
    )
    on conflict (reference) do nothing
    returning id into v_tx_id;

    if v_tx_id is not null then
      update public.wallets
        set balance = balance + v_amount, updated_at = now()
      where id = v_wallet_id;
    end if;
  end loop;
end;
$$;

commit;