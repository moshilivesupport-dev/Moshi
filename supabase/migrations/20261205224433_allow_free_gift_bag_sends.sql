alter table public.live_gifts drop constraint if exists live_gifts_unit_price_check;
alter table public.live_gifts drop constraint if exists live_gifts_total_price_check;
alter table public.live_gifts add constraint live_gifts_unit_price_check check (unit_price >= 0);
alter table public.live_gifts add constraint live_gifts_total_price_check check (total_price >= 0);
