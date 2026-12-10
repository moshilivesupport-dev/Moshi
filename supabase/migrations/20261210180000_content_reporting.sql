-- Moshi: unified reports for live streams, live chat messages and users.
create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('live', 'chat_message', 'user')),
  target_id text not null check (length(target_id) between 1 and 200),
  live_id uuid,
  reported_user_id uuid references public.profiles(id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'nudity', 'violence', 'scam', 'copyright', 'other')),
  details text check (details is null or length(details) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'reviewing', 'resolved', 'rejected')),
  moderation_note text,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists content_reports_queue_idx on public.content_reports (status, created_at desc);
create index if not exists content_reports_target_idx on public.content_reports (target_type, target_id, created_at desc);
create index if not exists content_reports_reporter_idx on public.content_reports (reporter_id, created_at desc);
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon;
grant select, insert, update on public.content_reports to authenticated;
grant all on public.content_reports to service_role;

drop policy if exists "Users submit their own content reports" on public.content_reports;
create policy "Users submit their own content reports" on public.content_reports for insert to authenticated
with check (reporter_id = (select auth.uid()) and (reported_user_id is null or reported_user_id <> (select auth.uid())));
drop policy if exists "Admins read content reports" on public.content_reports;
create policy "Admins read content reports" on public.content_reports for select to authenticated using (public.is_admin());
drop policy if exists "Admins update content reports" on public.content_reports;
create policy "Admins update content reports" on public.content_reports for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.guard_content_report_update()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Only Moshi administrators can update reports'; end if;
  if new.id is distinct from old.id or new.reporter_id is distinct from old.reporter_id
    or new.target_type is distinct from old.target_type or new.target_id is distinct from old.target_id
    or new.live_id is distinct from old.live_id or new.reported_user_id is distinct from old.reported_user_id
    or new.reason is distinct from old.reason or new.details is distinct from old.details
    or new.created_at is distinct from old.created_at then raise exception 'Report source fields are immutable'; end if;
  new.updated_at := now();
  if new.status in ('resolved','rejected') and old.status is distinct from new.status then new.resolved_by := auth.uid(); new.resolved_at := now();
  elsif new.status in ('pending','reviewing') then new.resolved_by := null; new.resolved_at := null; end if;
  return new;
end; $$;
drop trigger if exists content_reports_guard_update on public.content_reports;
create trigger content_reports_guard_update before update on public.content_reports for each row execute function public.guard_content_report_update();

create or replace function public.prevent_content_report_spam()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.reporter_id::text || ':' || new.target_type || ':' || new.target_id, 0));
  if exists (select 1 from public.content_reports r where r.reporter_id = new.reporter_id and r.target_type = new.target_type and r.target_id = new.target_id and r.created_at > now() - interval '2 minutes') then
    raise exception 'REPORT_RATE_LIMITED' using errcode = '23505';
  end if;
  if (select count(*) from public.content_reports r where r.reporter_id = new.reporter_id and r.created_at > now() - interval '10 minutes') >= 8 then
    raise exception 'REPORT_RATE_LIMITED' using errcode = '23505';
  end if;
  return new;
end; $$;
drop trigger if exists content_reports_prevent_spam on public.content_reports;
create trigger content_reports_prevent_spam before insert on public.content_reports for each row execute function public.prevent_content_report_spam();
revoke all on function public.guard_content_report_update() from public, anon, authenticated;
revoke all on function public.prevent_content_report_spam() from public, anon, authenticated;
