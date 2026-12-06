-- Part 2: store presentation durations in the database, not in client code.
begin;

create table if not exists public.gift_animation_part2_duration_backup (
  gift_id uuid primary key references public.gifts(id) on delete cascade,
  animation_duration_ms integer,
  captured_at timestamptz not null default now()
);

insert into public.gift_animation_part2_duration_backup (gift_id, animation_duration_ms)
select id, animation_duration_ms
from public.gifts
where is_active = true
on conflict (gift_id) do nothing;

-- Durations follow the animation tier already derived from gift_tiers.type_animation.
update public.gifts
set animation_duration_ms = case animation_tier
  when 'banner' then 3000
  when 'overlay' then 2500
  when 'fullscreen' then 6000
  else animation_duration_ms
end,
updated_at = now()
where is_active = true
  and animation_tier in ('banner','overlay','fullscreen');

commit;
