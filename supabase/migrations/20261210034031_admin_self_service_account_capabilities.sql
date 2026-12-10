-- Allow allow-listed Moshi admins to manage their own seller and artist badges
-- without changing the protected admin role or entering application queues.

create or replace function public.admin_set_own_account_capability(
  p_admin_id uuid,
  p_capability text,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_seller_status text;
  v_artist_status text;
  v_request_status text;
  v_admin_note text;
begin
  if p_admin_id is null
     or not exists (select 1 from public.admin_users where user_id = p_admin_id) then
    raise exception 'Accès administrateur refusé';
  end if;

  if p_capability not in ('seller', 'artist') then
    raise exception 'Statut à modifier invalide';
  end if;

  if p_enabled is null then
    raise exception 'État du statut invalide';
  end if;

  select *
    into v_profile
    from public.profiles
   where id = p_admin_id
   for update;

  if not found or v_profile.role <> 'admin' then
    raise exception 'Le compte administrateur est introuvable ou invalide';
  end if;

  v_seller_status := v_profile.seller_status;
  v_artist_status := v_profile.artist_status;
  v_request_status := case when p_enabled then 'approved' else 'rejected' end;
  v_admin_note := case
    when p_enabled then 'Statut activé directement par le compte administrateur.'
    else 'Demande clôturée lors de la désactivation directe du statut administrateur.'
  end;

  if p_capability = 'seller' then
    v_seller_status := case when p_enabled then 'approved' else 'none' end;

    update public.profiles
       set seller_status = v_seller_status,
           updated_at = now()
     where id = p_admin_id;

    update public.seller_conversion_requests
       set status = v_request_status,
           admin_note = v_admin_note,
           reviewed_at = now(),
           reviewed_by = p_admin_id,
           updated_at = now()
     where user_id = p_admin_id
       and status = 'pending';
  else
    v_artist_status := case when p_enabled then 'approved' else 'none' end;

    update public.profiles
       set artist_status = v_artist_status,
           updated_at = now()
     where id = p_admin_id;

    update public.artist_conversion_requests
       set status = v_request_status,
           admin_note = v_admin_note,
           reviewed_at = now(),
           reviewed_by = p_admin_id,
           updated_at = now()
     where user_id = p_admin_id
       and status = 'pending';
  end if;

  insert into public.admin_activity_logs (
    admin_id, action, target_type, target_id, details
  ) values (
    p_admin_id,
    case
      when p_capability = 'seller' and p_enabled then 'admin_self_seller_enabled'
      when p_capability = 'seller' then 'admin_self_seller_disabled'
      when p_enabled then 'admin_self_artist_enabled'
      else 'admin_self_artist_disabled'
    end,
    'profile',
    p_admin_id::text,
    jsonb_build_object(
      'capability', p_capability,
      'enabled', p_enabled,
      'seller_status', v_seller_status,
      'artist_status', v_artist_status,
      'admin_role_preserved', true
    )
  );

  return jsonb_build_object(
    'success', true,
    'capability', p_capability,
    'enabled', p_enabled,
    'seller_status', v_seller_status,
    'artist_status', v_artist_status,
    'role', 'admin'
  );
end;
$$;

revoke all on function public.admin_set_own_account_capability(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_own_account_capability(uuid, text, boolean)
  to service_role;
