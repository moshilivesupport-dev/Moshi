-- New accounts always start as standard Moshi users.
-- Seller access is granted only after the protected admin review workflow.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  is_bootstrap_admin boolean;
  assigned_role text;
begin
  is_bootstrap_admin := lower(coalesce(new.email, '')) = 'princezapparro@gmail.com';
  -- Never trust raw_user_meta_data for roles: users can edit this metadata.
  assigned_role := case when is_bootstrap_admin then 'admin' else 'acheteur' end;

  insert into public.profiles (id, username, full_name, role, seller_status)
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'username', ''),
    nullif(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), ''),
    assigned_role,
    'none'
  )
  on conflict (id) do nothing;

  insert into public.wallets(user_id) values (new.id)
  on conflict (user_id) do nothing;

  if is_bootstrap_admin then
    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{\"role\":\"admin\"}'::jsonb
    where id = new.id;
    insert into public.admin_users(user_id, email)
    values (new.id, lower(new.email))
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
