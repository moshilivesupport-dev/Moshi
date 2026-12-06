-- Moshi LIVE gifts: optional GLB 3D artwork, independent from gift pricing and settlement.
alter table public.gifts
  add column if not exists model_url text;

comment on column public.gifts.model_url is
  'Optional public same-origin URL for the gift GLB model; presentation only, never used for payment or gift value.';
