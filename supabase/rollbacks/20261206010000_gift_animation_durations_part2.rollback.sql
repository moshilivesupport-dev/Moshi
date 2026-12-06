-- Restore every active gift duration to the value captured before Part 2.
begin;
update public.gifts g
set animation_duration_ms = b.animation_duration_ms,
    updated_at = now()
from public.gift_animation_part2_duration_backup b
where b.gift_id = g.id;

drop table if exists public.gift_animation_config;
drop table if exists public.gift_animation_part2_duration_backup;
commit;
