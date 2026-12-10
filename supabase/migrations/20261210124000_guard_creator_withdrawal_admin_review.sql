begin;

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

  if v_withdrawal.request_id is null
     or v_withdrawal.reference not like 'creator-withdrawal:%' then
    raise exception 'Cette demande ne fait pas partie du flux de retrait des cadeaux créateur.';
  end if;

  if not exists (
    select 1 from public.wallet_transactions t
    where t.user_id = v_withdrawal.user_id
      and t.reference = 'creator-withdrawal-request:' || v_withdrawal.id::text
  ) then
    raise exception 'Écriture de réservation introuvable dans le portefeuille.';
  end if;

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

revoke all on function public.admin_review_creator_withdrawal(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_review_creator_withdrawal(uuid, text, text, uuid) to service_role;

commit;