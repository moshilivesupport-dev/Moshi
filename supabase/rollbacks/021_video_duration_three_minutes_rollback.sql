-- Rollback 021: restore the previous 45-second video ceiling.
-- Run only if the application code has also been reverted to 45 seconds.

do $rollback_021$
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
       and pg_get_constraintdef(oid) ilike '%180%'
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
      add constraint videos_duration_seconds_max_45_check
      check (duration_seconds > 0 and duration_seconds <= 45);
  end if;

  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'videos'
       and column_name = 'duration'
  ) then
    alter table public.videos
      add constraint videos_duration_max_45_check
      check (duration > 0 and duration <= 45);
  end if;
end;
$rollback_021$;
