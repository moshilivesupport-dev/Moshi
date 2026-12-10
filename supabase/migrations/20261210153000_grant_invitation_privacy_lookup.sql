-- The live invitation API reads the invitee's privacy JSON and, when
-- required, checks whether the invitee follows the host. Both reads run
-- through the server-only service_role client.
-- RLS bypass does not grant SQL table privileges, so add the minimum SELECT
-- grants required by these checks. RLS remains enabled for client roles.

grant usage on schema public to service_role;
grant select on table public.user_settings to service_role;
grant select on table public.follows to service_role;
