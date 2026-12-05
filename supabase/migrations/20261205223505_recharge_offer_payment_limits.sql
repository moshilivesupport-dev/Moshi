alter table public.recharge_offers
  add column if not exists max_per_transaction_xof bigint not null default 2500000 check (max_per_transaction_xof between 100 and 2500000),
  add column if not exists max_per_day_xof bigint not null default 5000000 check (max_per_day_xof between 100 and 50000000);
