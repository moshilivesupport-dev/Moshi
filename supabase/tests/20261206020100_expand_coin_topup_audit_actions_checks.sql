-- Verify the top-up audit events emitted by the API are accepted.
begin;
do $$
declare
  v_user_id uuid;
begin
  select id into v_user_id from auth.users order by created_at limit 1;
  if v_user_id is null then
    raise exception 'No auth user available for the audit action test.';
  end if;
  insert into public.coin_topup_attempts(user_id,action,metadata)
  values
    (v_user_id,'below_minimum','{"test":true}'),
    (v_user_id,'transaction_limit_exceeded','{"test":true}');
end $$;
rollback;
