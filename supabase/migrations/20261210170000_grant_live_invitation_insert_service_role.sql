-- Live invitation creation is performed by the server-only service_role client.
-- RLS stays enabled and authenticated users do not receive INSERT privileges.
grant usage on schema public to service_role;
grant insert on table public.live_invitations to service_role;
