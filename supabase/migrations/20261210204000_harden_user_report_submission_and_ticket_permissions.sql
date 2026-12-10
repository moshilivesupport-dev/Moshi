-- End users may submit their own tickets/reports but cannot alter decisions,
-- moderation status, assignments, or administrative responses.

revoke all on table public.support_tickets from anon, authenticated;
grant select, insert on table public.support_tickets to authenticated;
grant select, update on table public.support_tickets to service_role;

drop policy if exists support_owner_insert on public.support_tickets;
create policy support_owner_insert
on public.support_tickets
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'open'
  and priority = 'normal'
  and assigned_to is null
  and admin_response is null
  and resolved_by is null
  and resolved_at is null
  and nullif(trim(subject), '') is not null
  and nullif(trim(description), '') is not null
);

-- Content reports: only the reporter may submit a pending report; the moderation
-- fields are assigned exclusively by the trusted moderation API.
revoke update, delete, truncate on table public.content_reports from anon, authenticated;
drop policy if exists "Users submit their own content reports" on public.content_reports;
create policy "Users submit their own content reports"
on public.content_reports
for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and (reported_user_id is null or reported_user_id <> (select auth.uid()))
  and status = 'pending'
  and moderation_note is null
  and resolved_by is null
  and resolved_at is null
  and (
    target_type <> 'user'
    or (
      reported_user_id is not null
      and target_id = reported_user_id::text
      and reported_user_id <> (select auth.uid())
    )
  )
  and (target_type <> 'live' or (live_id is not null and target_id = live_id::text))
  and (target_type <> 'chat_message' or live_id is not null)
);

-- Video reports: status is always pending on submission; only admin routes
-- can change it after review.
revoke update, delete, truncate on table public.video_reports from anon, authenticated;
drop policy if exists "users create reports" on public.video_reports;
create policy "users create reports"
on public.video_reports
for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and status = 'pending'
);

-- Video-comment reports are submitted through the server reporting endpoint.
revoke insert, update, delete, truncate on table public.video_comment_reports from anon, authenticated;
