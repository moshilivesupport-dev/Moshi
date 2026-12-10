-- Server-side comment moderation uses createAdminClient() after validating
-- the session and checking ownership. Give it only the required table actions.
grant select, update, delete on table public.video_comments to service_role;
grant insert on table public.video_comment_reports to service_role;
