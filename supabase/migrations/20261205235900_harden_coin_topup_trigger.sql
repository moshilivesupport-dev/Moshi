-- Restrict the coin top-up validator to trigger execution only.
revoke all on function public.moshi_validate_coin_topup() from public, anon, authenticated, service_role;
