-- Restore PostgreSQL's default function execution grant if this hardening is rolled back.
grant execute on function public.moshi_validate_coin_topup() to public;
