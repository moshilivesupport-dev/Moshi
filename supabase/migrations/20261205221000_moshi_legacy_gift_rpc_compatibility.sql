begin;
-- Temporary compatibility for the currently deployed client.
-- Revoke this 4-argument overload after the frontend using p_request_id is deployed.
create or replace function public.send_live_gift(
  p_live_id uuid,
  p_gift_id uuid,
  p_quantity integer default 1,
  p_recipient_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_live public.lives%rowtype;
  v_gift public.gifts%rowtype;
  v_wallet public.wallets%rowtype;
  v_total bigint;
  v_live_gift_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Quantité invalide.';
  end if;

  select * into v_live
  from public.lives
  where id = p_live_id and status = 'live'
  for share;
  if not found then
    raise exception 'Ce live est introuvable ou terminé.';
  end if;

  select * into v_gift
  from public.gifts
  where id = p_gift_id and is_active = true
  for update;
  if not found then
    raise exception 'Ce cadeau n’est plus disponible.';
  end if;

  if v_gift.stock_quantity is not null and v_gift.stock_quantity < p_quantity then
    raise exception 'Stock de cadeaux insuffisant.';
  end if;

  if p_recipient_id is not null and p_recipient_id not in (v_live.host_id, v_live.opponent_id) then
    raise exception 'Destinataire non autorisé pour ce live.';
  end if;

  v_total := v_gift.price * p_quantity;

  insert into public.wallets(user_id, balance, coins_balance, currency)
  values (v_user_id, 0, 0, 'XOF')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.wallets
  where user_id = v_user_id
  for update;
  if not found then
    raise exception 'Portefeuille introuvable.';
  end if;

  if v_wallet.coins_balance < v_total then
    raise exception 'Solde de coins insuffisant.';
  end if;

  update public.wallets
  set coins_balance = coins_balance - v_total,
      updated_at = now()
  where id = v_wallet.id
  returning * into v_wallet;

  insert into public.live_gifts(
    live_id, gift_id, sender_id, recipient_id, quantity, unit_price, total_price
  ) values (
    p_live_id, p_gift_id, v_user_id, coalesce(p_recipient_id, v_live.host_id),
    p_quantity, v_gift.price, v_total
  ) returning id into v_live_gift_id;

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_user_id, 'gift_debit', v_total, 'COIN', 'completed',
    'live-gift:' || v_live_gift_id::text,
    'Cadeau envoyé pendant un live',
    jsonb_build_object('live_id', p_live_id, 'gift_id', p_gift_id,
      'quantity', p_quantity, 'recipient_id', coalesce(p_recipient_id, v_live.host_id))
  );

  if v_gift.stock_quantity is not null then
    update public.gifts
    set stock_quantity = stock_quantity - p_quantity, updated_at = now()
    where id = p_gift_id;
  end if;

  return jsonb_build_object(
    'live_gift_id', v_live_gift_id,
    'coins_balance', v_wallet.coins_balance,
    'total_price', v_total
  );
end;
$function$;

grant execute on function public.send_live_gift(uuid, uuid, integer, uuid) to authenticated;
commit;