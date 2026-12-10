-- The LiveKit token endpoint uses the server-side service_role client
-- to validate the live and accepted guest invitations before issuing a token.
-- RLS bypass does not replace SQL table privileges: explicit SELECT grants
-- are required for PostgREST access.

grant usage on schema public to service_role;
grant select on table public.lives to service_role;
grant select on table public.live_invitations to service_role;
