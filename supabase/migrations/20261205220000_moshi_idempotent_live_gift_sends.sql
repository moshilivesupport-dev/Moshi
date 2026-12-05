-- Idempotent live gift charging.
-- A client must reuse the same request UUID when retrying the same send.
begin;

create table if not exists public.live_gift_send_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null,
  live_id uuid not null references public.lives(id) on delete restrict,
  gift_id uuid not null references public.gifts(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 999),
  recipient_id uuid,
  live_gift_id uuid unique references public.live_gifts(id) on delete restrict,
  response jsonb,
  created_at timestamptz not null default now(),
  constraint live_gift_send_requests_user_request_uidx unique (user_id, request_id)
);

alter table public.live_gift_send_requests enable row level security;
revoke all on public.live_gift_send_requests from public, anon, authenticated;

create or replace function public.send_live_gift(
  p_live_id uuid,
  p_gift_id uuid,
  p_quantity integer,
  p_recipient_id uuid,
  p_request_id uuid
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
  v_request public.live_gift_send_requests%rowtype;
  v_request_row_id uuid;
  v_is_new_request boolean := false;
  v_total bigint;
  v_live_gift_id uuid;
  v_recipient_id uuid;
  v_response jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentification requise.';
  end if;
  if p_request_id is null then
    raise exception 'Identifiant de requête requis.';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Quantité invalide.';
  end if;

  insert into public.live_gift_send_requests (
    user_id, request_id, live_id, gift_id, quantity, recipient_id
  ) values (
    v_user_id, p_request_id, p_live_id, p_gift_id, p_quantity, p_recipient_id
  )
  on conflict (user_id, request_id) do nothing
  returning id into v_request_row_id;

  v_is_new_request := found;

  if not v_is_new_request then
    select * into v_request
    from public.live_gift_send_requests
    where user_id = v_user_id and request_id = p_request_id
    for update;

    if v_request.live_id is distinct from p_live_id
      or v_request.gift_id is distinct from p_gift_id
      or v_request.quantity is distinct from p_quantity
      or v_request.recipient_id is distinct from p_recipient_id then
      raise exception 'Cet identifiant de requête a déjà été utilisé pour un autre cadeau.';
    end if;

    if v_request.response is null then
      raise exception 'Envoi du cadeau déjà en cours. Réessaie avec le même identifiant.';
    end if;

    return v_request.response;
  end if;

  select * into v_live
  from public.lives
  where id = p_live_id and status = 'live'
  for share;

  if not found then
    raise exception 'Ce live est introuvable ou terminé.';
  end if;

  if p_recipient_id is not null
    and p_recipient_id not in (v_live.host_id, v_live.opponent_id) then
    raise exception 'Destinataire non autorisé pour ce live.';
  end if;

  v_recipient_id := coalesce(p_recipient_id, v_live.host_id);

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
    p_live_id, p_gift_id, v_user_id, v_recipient_id,
    p_quantity, v_gift.price, v_total
  ) returning id into v_live_gift_id;

  insert into public.wallet_transactions(
    wallet_id, user_id, type, amount, currency, status, reference, description, metadata
  ) values (
    v_wallet.id, v_user_id, 'gift_debit', v_total, 'COIN', 'completed',
    'live-gift:' || v_live_gift_id::text,
    'Cadeau envoyé pendant un live',
    jsonb_build_object(
      'live_id', p_live_id,
      'gift_id', p_gift_id,
      'quantity', p_quantity,
      'recipient_id', v_recipient_id,
      'request_id', p_request_id
    )
  );

  if v_gift.stock_quantity is not null then
    update public.gifts
    set stock_quantity = stock_quantity - p_quantity, updated_at = now()
    where id = p_gift_id;
  end if;

  v_response := jsonb_build_object(
    'live_gift_id', v_live_gift_id,
    'coins_balance', v_wallet.coins_balance,
    'total_price', v_total,
    'request_id', p_request_id
  );

  update public.live_gift_send_requests
  set live_gift_id = v_live_gift_id,
      response = v_response
  where id = v_request_row_id;

  return v_response;
end;
$function$;

-- The old signature cannot safely deduplicate retries; force old clients to update.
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
begin
  raise exception 'Mise à jour requise : identifiant de requête manquant pour sécuriser cet envoi.';
end;
$function$;

revoke all on function public.send_live_gift(uuid, uuid, integer, uuid) from public, anon, authenticated;
revoke all on function public.send_live_gift(uuid, uuid, integer, uuid, uuid) from public, anon;
grant execute on function public.send_live_gift(uuid, uuid, integer, uuid, uuid) to authenticated;

commit;
