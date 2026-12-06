-- Run after applying 20261206010000_gift_animation_durations_part2.sql.
do $$
declare
  v_banner integer;
  v_overlay integer;
  v_fullscreen integer;
begin
  select count(*) into v_banner from public.gifts where is_active=true and animation_tier='banner' and animation_duration_ms=3000;
  select count(*) into v_overlay from public.gifts where is_active=true and animation_tier='overlay' and animation_duration_ms=2500;
  select count(*) into v_fullscreen from public.gifts where is_active=true and animation_tier='fullscreen' and animation_duration_ms=6000;
  if v_banner <> 99 or v_overlay <> 77 or v_fullscreen <> 66 then
    raise exception 'Partie 2 : durées inattendues (banner %, overlay %, fullscreen %).', v_banner, v_overlay, v_fullscreen;
  end if;
  if exists (select 1 from public.gifts where is_active=true and animation_tier not in ('banner','overlay','fullscreen')) then
    raise exception 'Partie 2 : un cadeau actif possède un palier d’animation inconnu.';
  end if;
  if not exists (select 1 from public.gift_animation_config where id=true and combo_window_ms=5000 and combo_press_ms=420 and max_pending_animations=10 and max_visible_banners=3 and max_visible_overlays=1 and max_visible_fullscreen=1) then
    raise exception 'Partie 2 : configuration de file/combos incorrecte.';
  end if;
  if (select count(*) from public.gift_tiers) <> 3 then
    raise exception 'Partie 2 : les trois paliers gift_tiers ne sont pas présents.';
  end if;
end $$;
