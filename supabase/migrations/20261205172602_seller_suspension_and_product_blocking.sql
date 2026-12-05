alter table public.profiles drop constraint if exists profiles_seller_status_check;
alter table public.profiles add constraint profiles_seller_status_check
  check (seller_status = any (array['none','pending','approved','rejected','suspended']::text[]));

create table if not exists public.seller_moderation_suspensions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  suspended_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  previous_product_statuses jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  reactivated_by uuid references public.profiles(id) on delete set null,
  reactivated_at timestamptz
);
create unique index if not exists seller_moderation_one_active_suspension
  on public.seller_moderation_suspensions(user_id) where active = true;
alter table public.seller_moderation_suspensions enable row level security;
revoke all on public.seller_moderation_suspensions from anon, authenticated;

create or replace function public.admin_set_seller_suspension(
  p_user_id uuid, p_action text, p_admin_id uuid, p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_suspension public.seller_moderation_suspensions%rowtype;
  v_previous jsonb;
begin
  if not exists (select 1 from public.admin_users where user_id = p_admin_id) then
    raise exception 'Accès administrateur refusé';
  end if;
  if p_action not in ('suspend','reactivate') then raise exception 'Action invalide'; end if;
  if p_action = 'suspend' and (p_reason is null or length(trim(p_reason)) < 5 or length(trim(p_reason)) > 1000) then
    raise exception 'Le motif de suspension doit contenir entre 5 et 1000 caractères';
  end if;

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found or v_profile.role <> 'vendeur' then raise exception 'Vendeur introuvable'; end if;

  if p_action = 'suspend' then
    if v_profile.seller_status <> 'approved' then raise exception 'Ce vendeur n’est pas actif'; end if;
    select coalesce(jsonb_object_agg(id::text, status), '{}'::jsonb) into v_previous
      from public.products where seller_id = p_user_id and status = 'active';
    update public.products set status = 'rejected', updated_at = now()
     where seller_id = p_user_id and status = 'active';
    insert into public.seller_moderation_suspensions(user_id, suspended_by, reason, previous_product_statuses, active)
    values (p_user_id, p_admin_id, trim(p_reason), v_previous, true);
    update public.profiles set seller_status = 'suspended', updated_at = now() where id = p_user_id;
    insert into public.admin_activity_logs(admin_id, action, target_type, target_id, details)
    values (p_admin_id, 'seller_suspended', 'seller', p_user_id::text,
      jsonb_build_object('reason', trim(p_reason), 'blocked_products', (select count(*) from jsonb_object_keys(v_previous))));
    return jsonb_build_object('success', true, 'seller_status', 'suspended');
  end if;

  if v_profile.seller_status <> 'suspended' then raise exception 'Ce vendeur n’est pas suspendu'; end if;
  select * into v_suspension from public.seller_moderation_suspensions
   where user_id = p_user_id and active = true order by created_at desc limit 1 for update;
  if not found then raise exception 'Dossier de suspension introuvable'; end if;

  update public.products p set status = entry.value, updated_at = now()
    from jsonb_each_text(v_suspension.previous_product_statuses) as entry
   where p.id::text = entry.key and p.seller_id = p_user_id and p.status = 'rejected';
  update public.profiles set seller_status = 'approved', updated_at = now() where id = p_user_id;
  update public.seller_moderation_suspensions
     set active = false, reactivated_by = p_admin_id, reactivated_at = now()
   where id = v_suspension.id;
  insert into public.admin_activity_logs(admin_id, action, target_type, target_id, details)
  values (p_admin_id, 'seller_reactivated', 'seller', p_user_id::text,
    jsonb_build_object('suspension_id', v_suspension.id));
  return jsonb_build_object('success', true, 'seller_status', 'approved');
end;
$$;

revoke all on function public.admin_set_seller_suspension(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.admin_set_seller_suspension(uuid,text,uuid,text) to service_role;
