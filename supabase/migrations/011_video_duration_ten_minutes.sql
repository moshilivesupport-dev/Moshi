-- Migration 011: allow Moshi videos up to 10 minutes.
-- Keeps existing rows and all other constraints intact.
do $$
declare
  constraint_row record;
begin
  if to_regclass('public.videos') is null then
    raise exception 'La table public.videos est introuvable.';
  end if;

  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.videos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%duration%'
      and pg_get_constraintdef(oid) ilike '%45%'
  loop
    execute format('alter table public.videos drop constraint %I', constraint_row.conname);
  end loop;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos' and column_name = 'duration_seconds'
  ) then
    alter table public.videos
      add constraint videos_duration_seconds_max_600_check
      check (duration_seconds > 0 and duration_seconds <= 600);
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos' and column_name = 'duration'
  ) then
    alter table public.videos
      add constraint videos_duration_max_600_check
      check (duration > 0 and duration <= 600);
  end if;
end $$;
