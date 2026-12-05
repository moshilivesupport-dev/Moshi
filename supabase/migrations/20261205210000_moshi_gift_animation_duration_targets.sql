-- Align the live gift animation durations with the approved Moshi targets.
-- Durations are visual only; the LiveKit stream is never paused.
begin;

update public.gifts
set animation_duration_ms = case
  when price between 10 and 100 then 2500
  when price between 200 and 500 then 3500
  when price between 1000 and 5000 then 5000
  when price between 10000 and 25000 then 7000
  when price = 50000 then 10000
  when price = 100000 then 13000
  when price = 250000 then 15500
  when price = 500000 then 19500
  else animation_duration_ms
end,
updated_at = now()
where is_active = true
  and category in (
    'animaux', 'royal', 'vehicules', 'nourriture', 'maisons',
    'amour', 'fin_annee', 'ceremonies', 'nature', 'fantaisie', 'musique'
  )
  and price in (
    10, 20, 50, 100, 200, 500,
    1000, 2000, 5000,
    10000, 15000, 20000, 25000,
    50000, 100000, 250000, 500000
  );

commit;
