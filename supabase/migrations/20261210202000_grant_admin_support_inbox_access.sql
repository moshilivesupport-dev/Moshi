-- The admin inbox uses the server-only service key after requireAdmin()
-- validates the current user against public.admin_users.
grant select, update on table public.support_tickets to service_role;
grant select on table public.profiles to service_role;
grant select on table public.orders to service_role;
