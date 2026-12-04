create or replace function public.confirm_viral_ai_payment(
  p_payment_id uuid,
  p_provider_transaction_id text,
  p_raw_response jsonb default '{}'::jsonb
) returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_payment public.viral_ai_payments%rowtype;
  v_current_end timestamptz;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_now timestamptz := now();
begin
  if current_user <> 'service_role' then raise exception 'Not allowed'; end if;
  select * into v_payment from public.viral_ai_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_payment.status = 'accepted' then return false; end if;
  if v_payment.status <> 'pending' then raise exception 'Payment is not pending'; end if;
  if v_payment.provider_transaction_id is distinct from p_provider_transaction_id then raise exception 'Provider transaction mismatch'; end if;
  select current_period_end into v_current_end
    from public.viral_ai_subscriptions where user_id = v_payment.user_id for update;
  v_period_start := case when v_current_end is not null and v_current_end > v_now then v_current_end else v_now end;
  v_period_end := v_period_start + interval '30 days';
  insert into public.viral_ai_subscriptions (
    user_id,status,price_usd,amount_xof,currency,provider,current_period_start,current_period_end,
    cancel_at_period_end,last_payment_reference,provider_transaction_id,updated_at
  ) values (
    v_payment.user_id,'active',6.00,v_payment.amount_xof,'XOF','cinetpay',v_period_start,v_period_end,
    false,v_payment.merchant_transaction_id,p_provider_transaction_id,v_now
  )
  on conflict (user_id) do update set
    status='active',price_usd=6.00,amount_xof=excluded.amount_xof,currency='XOF',provider='cinetpay',
    current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,
    cancel_at_period_end=false,last_payment_reference=excluded.last_payment_reference,
    provider_transaction_id=excluded.provider_transaction_id,updated_at=v_now;
  update public.viral_ai_payments set status='accepted',
    raw_response=coalesce(p_raw_response,'{}'::jsonb),verified_at=v_now where id=v_payment.id;
  return true;
end;
$$;
revoke all on function public.confirm_viral_ai_payment(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.confirm_viral_ai_payment(uuid,text,jsonb) to service_role;
