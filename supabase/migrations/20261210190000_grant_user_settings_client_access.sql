-- The RLS policies already scope settings rows to auth.uid(), but the
-- authenticated role had no table privileges. PostgREST therefore rejected
-- every browser upsert before the RLS policies could authorize it.
grant select, insert, update on table public.user_settings to authenticated;
grant all on table public.user_settings to service_role;
