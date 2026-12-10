-- Enforce target consistency and prevent self-reporting even through direct Data API inserts.
drop policy if exists "Users submit their own content reports" on public.content_reports;
create policy "Users submit their own content reports"
  on public.content_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (reported_user_id is null or reported_user_id <> (select auth.uid()))
    and (
      target_type <> 'user'
      or (
        reported_user_id is not null
        and target_id = reported_user_id::text
        and reported_user_id <> (select auth.uid())
      )
    )
    and (
      target_type <> 'live'
      or (live_id is not null and target_id = live_id::text)
    )
    and (target_type <> 'chat_message' or live_id is not null)
  );