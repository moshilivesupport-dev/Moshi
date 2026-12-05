create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Authenticated users may only submit/re-submit a seller application.
  -- The service-role path is reachable only through the server API, which
  -- independently requires requireAdmin() and checks admin_users in its RPC.
  if not public.is_admin()
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    if new.role is distinct from old.role then
      raise exception 'Le rôle du compte ne peut pas être modifié directement';
    end if;

    if new.seller_status is distinct from old.seller_status
       and not (
         new.seller_status = 'pending'
         and old.seller_status in ('none', 'rejected')
       ) then
      raise exception 'Le statut vendeur ne peut pas être modifié directement';
    end if;
  end if;

  return new;
end;
$$;
