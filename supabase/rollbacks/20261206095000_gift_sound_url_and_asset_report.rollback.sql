-- ROLLBACK MANUEL de 20261206095000_gift_sound_url_and_asset_report.sql
drop view if exists public.admin_gift_asset_coverage;
alter table public.gifts drop column if exists sound_url;
