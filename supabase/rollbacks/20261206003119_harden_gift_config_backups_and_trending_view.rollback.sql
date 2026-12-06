-- Restore the previous view execution mode and RLS state.
-- Client grants on internal backup snapshots remain revoked intentionally.
alter view public.trending_hashtags reset (security_invoker);
alter table public.coin_packs_part1_backup disable row level security;
alter table public.gift_tier_fields_part1_backup disable row level security;

-- gift_animation_config remains read-only for anon/authenticated.
revoke all on table public.gift_animation_config from public, anon, authenticated;
grant select on table public.gift_animation_config to anon, authenticated;
