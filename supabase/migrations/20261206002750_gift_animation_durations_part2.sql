-- Part 2: store presentation durations in the database, not in client code.
begin;

create table if not exists public.gift_animation_part2_duration_backup (
  gift_id uuid primary key,
  animation_duration_ms integer,
  captured_at timestamptz not null default now()
);

insert into public.gift_animation_part2_duration_backup (gift_id, animation_duration_ms)
select id, animation_duration_ms
from public.gifts
where is_active = true
on conflict (gift_id) do nothing;

alter table public.gift_animation_part2_duration_backup enable row level security;
revoke all on public.gift_animation_part2_duration_backup from public, anon, authenticated;
grant all on public.gift_animation_part2_duration_backup to service_role;


-- Runtime queue/combo limits are configurable data, not client constants.
create table public.gift_animation_config (
  id boolean primary key default true check (id),
  combo_window_ms integer not null check (combo_window_ms >= 0),
  combo_press_ms integer not null check (combo_press_ms >= 0),
  max_pending_animations integer not null check (max_pending_animations >= 1),
  max_visible_banners integer not null check (max_visible_banners >= 1),
  max_visible_overlays integer not null check (max_visible_overlays >= 1),
  max_visible_fullscreen integer not null check (max_visible_fullscreen >= 1),
  updated_at timestamptz not null default now()
);
insert into public.gift_animation_config
  (id, combo_window_ms, combo_press_ms, max_pending_animations, max_visible_banners, max_visible_overlays, max_visible_fullscreen)
values (true, 5000, 420, 10, 3, 1, 1);
alter table public.gift_animation_config enable row level security;
create policy gift_animation_config_public_read on public.gift_animation_config
for select to anon, authenticated using (true);
grant select on public.gift_animation_config to anon, authenticated;
revoke insert, update, delete on public.gift_animation_config from public, anon, authenticated;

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
