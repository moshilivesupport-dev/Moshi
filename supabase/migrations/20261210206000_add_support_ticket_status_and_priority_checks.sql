do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.support_tickets'::regclass
      and conname='support_tickets_status_check'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_status_check
      check (status in ('open','in_progress','resolved','closed'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.support_tickets'::regclass
      and conname='support_tickets_priority_check'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_priority_check
      check (priority in ('low','normal','high','urgent'));
  end if;
end
$$;
