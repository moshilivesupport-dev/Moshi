-- Keep all audit events emitted by the coin top-up API valid.
alter table public.coin_topup_attempts
  drop constraint if exists coin_topup_attempts_action_check;

alter table public.coin_topup_attempts
  add constraint coin_topup_attempts_action_check
  check (action = any (array[
    'created'::text,
    'resumed'::text,
    'provider_init_failed'::text,
    'cancelled'::text,
    'status_check'::text,
    'webhook_success'::text,
    'webhook_failure'::text,
    'rate_limited'::text,
    'below_minimum'::text,
    'transaction_limit_exceeded'::text
  ]));
