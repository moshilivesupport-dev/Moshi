-- Align support_tickets with the report form and admin inbox.
-- Keep the legacy "message" column so older clients continue to work.

alter table public.support_tickets
  add column if not exists category text not null default 'other',
  add column if not exists description text,
  add column if not exists order_id uuid,
  add column if not exists stream_id uuid,
  add column if not exists admin_response text,
  add column if not exists resolved_by uuid,
  add column if not exists resolved_at timestamptz;

update public.support_tickets
set description = coalesce(nullif(description, ''), message)
where description is null or description = '';

alter table public.support_tickets
  alter column description set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.support_tickets'::regclass
      and conname = 'support_tickets_category_check'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_category_check
      check (category in (
        'purchase','transaction','payment','delivery','user_behavior',
        'live','account','payout','other'
      ));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.support_tickets'::regclass
      and conname = 'support_tickets_order_id_fkey'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.support_tickets'::regclass
      and conname = 'support_tickets_resolved_by_fkey'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_resolved_by_fkey
      foreign key (resolved_by) references public.profiles(id) on delete set null;
  end if;
end
$$;

create or replace function public.sync_support_ticket_legacy_message()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if nullif(trim(coalesce(new.description, '')), '') is null then
      new.description := new.message;
    end if;
    if nullif(trim(coalesce(new.message, '')), '') is null then
      new.message := new.description;
    end if;
  else
    if new.description is distinct from old.description
       and new.message is not distinct from old.message then
      new.message := new.description;
    elsif new.message is distinct from old.message
       and new.description is not distinct from old.description then
      new.description := new.message;
    end if;
  end if;

  if new.updated_at is null then new.updated_at := now(); end if;
  return new;
end;
$$;

drop trigger if exists support_tickets_sync_legacy_message on public.support_tickets;
create trigger support_tickets_sync_legacy_message
before insert or update on public.support_tickets
for each row execute function public.sync_support_ticket_legacy_message();

create index if not exists support_tickets_category_status_created_idx
on public.support_tickets (category, status, created_at desc);

-- Admin routes authenticate via admin_users, then use the server-only service key.
grant select, update on table public.support_tickets to service_role;
grant select on table public.profiles to service_role;
grant select on table public.orders to service_role;
