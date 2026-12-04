-- Migration 021: set the maximum duration of uploaded feed videos to 3 minutes.
-- This supersedes migration 011's 10-minute ceiling for the current product policy.
-- Safe for existing data: the previous application limit was 45 seconds.

do $migration_021$
declare
  constraint_row record;
begin
  if to_regclass('public.videos') is null then
    raise exception 'La table public.videos est introuvable.';
  end if;

  -- Remove only duration-related CHECK constraints that encode the former
  -- 45-second or 600-second ceilings. Preserve unrelated table constraints.
  for constraint_row in
    select conname, pg_get_constraintdef(oid) as definition
      from pg_constraint
     where conrelid = 'public.videos'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%duration%'
       and (
         pg_get_constraintdef(oid) ilike '%45%'
         or pg_get_constraintdef(oid) ilike '%600%'
       )
  loop
    execute format('alter table public.videos drop constraint %I', constraint_row.conname);
  end loop;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'videos'
       and column_name = 'duration_seconds'
  ) then
    alter table public.videos
      drop constraint if exists videos_duration_seconds_max_180_check;
    alter table public.videos
      add constraint videos_duration_seconds_max_180_check
      check (duration_seconds > 0 and duration_seconds <= 180);
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'videos'
       and column_name = 'duration'
  ) then
    alter table public.videos
      drop constraint if exists videos_duration_max_180_check;
    alter table public.videos
      add constraint videos_duration_max_180_check
      check (duration > 0 and duration <= 180);
  end if;
end;
$migration_021$;
