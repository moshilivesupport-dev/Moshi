-- Preserve the verified moderator identity when moderation writes use the server service role.
create or replace function public.guard_content_report_update()
returns trigger language plpgsql security definer set search_path = public, pg_catalog as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Only Moshi administrators can update reports';
  end if;
  if new.id is distinct from old.id
    or new.reporter_id is distinct from old.reporter_id
    or new.target_type is distinct from old.target_type
    or new.target_id is distinct from old.target_id
    or new.live_id is distinct from old.live_id
    or new.reported_user_id is distinct from old.reported_user_id
    or new.reason is distinct from old.reason
    or new.details is distinct from old.details
    or new.created_at is distinct from old.created_at then
    raise exception 'Report source fields are immutable';
  end if;
  new.updated_at := now();
  if new.status in ('resolved', 'rejected') and old.status is distinct from new.status then
    new.resolved_by := coalesce(auth.uid(), new.resolved_by);
    new.resolved_at := coalesce(new.resolved_at, now());
  elsif new.status in ('pending', 'reviewing') then
    new.resolved_by := null;
    new.resolved_at := null;
  end if;
  return new;
end;
$$;