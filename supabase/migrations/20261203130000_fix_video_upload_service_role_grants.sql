-- Moshi: restore server-side privileges required by the R2 video upload API.
-- The API uses the Supabase service-role client to create and read upload
-- sessions, update their state and insert published video rows.
-- No existing rows are modified or removed.
grant select, insert, update, delete
  on table public.video_upload_sessions
  to service_role;

grant select, insert, update, delete
  on table public.videos
  to service_role;
