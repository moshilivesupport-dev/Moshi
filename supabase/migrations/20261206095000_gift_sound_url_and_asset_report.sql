-- Moshi: URLs des sons cadeaux + vue de couverture des assets.
-- Déploiement volontairement manuel par l'administrateur.
alter table public.gifts
  add column if not exists sound_url text;

create or replace view public.admin_gift_asset_coverage
with (security_invoker = true)
as
select
  g.id,
  g.name,
  g.price,
  g.is_active,
  nullif(btrim(g.icon_url), '') is not null as has_icon_url,
  nullif(btrim(g.animation_url), '') is not null as has_animation_url,
  nullif(btrim(g.sound_url), '') is not null as has_sound_url,
  tier.id as tier_id,
  tier.name as tier_name,
  tier.type_animation
from public.gifts g
left join lateral (
  select t.id, t.name, t.type_animation
  from public.gift_tiers t
  where g.price between t.price_min and t.price_max
  order by t.sort_order
  limit 1
) tier on true;
