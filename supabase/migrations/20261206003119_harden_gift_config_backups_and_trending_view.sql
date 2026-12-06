-- Protect internal rollback snapshots and make the hashtag view honor caller RLS.
alter table public.coin_packs_part1_backup enable row level security;
alter table public.gift_tier_fields_part1_backup enable row level security;

revoke all on table public.coin_packs_part1_backup from public, anon, authenticated;
revoke all on table public.gift_tier_fields_part1_backup from public, anon, authenticated;

revoke all on table public.gift_animation_config from public, anon, authenticated;
grant select on table public.gift_animation_config to anon, authenticated;

alter view public.trending_hashtags set (security_invoker = true);
