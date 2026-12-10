begin;

alter function public.convert_creator_gift_balance_to_coins(bigint, uuid) set schema app_private;
alter function public.request_creator_withdrawal(bigint, text, text, uuid) set schema app_private;

grant usage on schema app_private to authenticated;
revoke all on function app_private.convert_creator_gift_balance_to_coins(bigint, uuid) from public, anon;
revoke all on function app_private.request_creator_withdrawal(bigint, text, text, uuid) from public, anon;
grant execute on function app_private.convert_creator_gift_balance_to_coins(bigint, uuid) to authenticated;
grant execute on function app_private.request_creator_withdrawal(bigint, text, text, uuid) to authenticated;

create or replace function public.convert_creator_gift_balance_to_coins(
  p_amount_xof bigint,
  p_request_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select app_private.convert_creator_gift_balance_to_coins(p_amount_xof, p_request_id);
$function$;

create or replace function public.request_creator_withdrawal(
  p_amount_xof bigint,
  p_method text,
  p_phone text,
  p_request_id uuid
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select app_private.request_creator_withdrawal(p_amount_xof, p_method, p_phone, p_request_id);
$function$;

revoke all on function public.convert_creator_gift_balance_to_coins(bigint, uuid) from public, anon;
revoke all on function public.request_creator_withdrawal(bigint, text, text, uuid) from public, anon;
grant execute on function public.convert_creator_gift_balance_to_coins(bigint, uuid) to authenticated;
grant execute on function public.request_creator_withdrawal(bigint, text, text, uuid) to authenticated;

commit;