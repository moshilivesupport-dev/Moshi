alter table public.seller_conversion_requests
  add column if not exists shop_name text,
  add column if not exists business_description text,
  add column if not exists country text,
  add column if not exists city text,
  add column if not exists category text,
  add column if not exists products_description text,
  add column if not exists product_source text,
  add column if not exists sample_product_images text[] not null default '{}',
  add column if not exists legal_compliance_confirmed boolean not null default false;

create or replace function public.submit_seller_conversion_request(
  p_shop_name text,
  p_business_description text,
  p_country text,
  p_city text,
  p_category text,
  p_products_description text,
  p_product_source text default null,
  p_sample_product_images text[] default '{}',
  p_legal_compliance_confirmed boolean default false
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_seller_status text;
  v_request_id uuid;
  v_images text[] := coalesce(p_sample_product_images, '{}');
begin
  if v_user_id is null then raise exception 'Authentification requise'; end if;

  select role, seller_status into v_role, v_seller_status
  from public.profiles where id = v_user_id;
  if not found then raise exception 'Profil introuvable'; end if;

  if v_role <> 'acheteur' or v_seller_status = 'approved' then
    raise exception 'Ce compte ne peut pas demander une conversion vendeur';
  end if;

  if nullif(trim(p_shop_name), '') is null or length(trim(p_shop_name)) > 100
     or nullif(trim(p_business_description), '') is null or length(trim(p_business_description)) > 1500
     or nullif(trim(p_country), '') is null or length(trim(p_country)) > 80
     or nullif(trim(p_city), '') is null or length(trim(p_city)) > 100
     or nullif(trim(p_category), '') is null or length(trim(p_category)) > 100
     or nullif(trim(p_products_description), '') is null or length(trim(p_products_description)) > 3000 then
    raise exception 'Certains champs obligatoires sont manquants ou trop longs';
  end if;

  if p_product_source is not null and length(trim(p_product_source)) > 500 then
    raise exception 'La provenance des produits ne doit pas dépasser 500 caractères';
  end if;

  if cardinality(v_images) > 4 then raise exception 'Tu peux joindre au maximum 4 photos de produits'; end if;
  if exists (select 1 from unnest(v_images) as img(url) where img.url !~ '^https://') then
    raise exception 'Les photos doivent être des liens HTTPS valides';
  end if;
  if p_legal_compliance_confirmed is distinct from true then
    raise exception 'Tu dois confirmer le respect des règles de vente de Moshi';
  end if;
  if exists (select 1 from public.seller_conversion_requests where user_id = v_user_id and status = 'pending') then
    raise exception 'Une demande est déjà en attente';
  end if;

  insert into public.seller_conversion_requests (
    user_id, status, shop_name, business_description, country, city,
    category, products_description, product_source, sample_product_images,
    legal_compliance_confirmed, reviewed_at, reviewed_by, admin_note
  ) values (
    v_user_id, 'pending', trim(p_shop_name), trim(p_business_description),
    trim(p_country), trim(p_city), trim(p_category), trim(p_products_description),
    nullif(trim(coalesce(p_product_source, '')), ''), v_images, true, null, null, null
  ) returning id into v_request_id;

  update public.profiles set seller_status = 'pending', updated_at = now() where id = v_user_id;
  return v_request_id;
end;
$$;

revoke all on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean) from public, anon;
grant execute on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean) to authenticated;
drop function if exists public.submit_seller_conversion_request();

create or replace function public.admin_review_seller_conversion_request(
  p_request_id uuid, p_decision text, p_admin_id uuid, p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.seller_conversion_requests%rowtype;
begin
  if not exists (select 1 from public.admin_users where user_id = p_admin_id) then
    raise exception 'Accès administrateur refusé';
  end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'Décision invalide'; end if;
  if p_admin_note is not null and length(p_admin_note) > 1000 then raise exception 'La note administrative est trop longue'; end if;

  select * into v_request from public.seller_conversion_requests where id = p_request_id for update;
  if not found then raise exception 'Demande introuvable'; end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande a déjà été traitée'; end if;

  update public.seller_conversion_requests
     set status = p_decision, admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
         reviewed_at = now(), reviewed_by = p_admin_id, updated_at = now()
   where id = p_request_id;

  update public.profiles
     set role = case when p_decision = 'approved' then 'vendeur' else 'acheteur' end,
         seller_status = p_decision, updated_at = now()
   where id = v_request.user_id;

  insert into public.admin_activity_logs (admin_id, action, target_type, target_id, details)
  values (
    p_admin_id,
    case when p_decision = 'approved' then 'seller_application_approved' else 'seller_application_rejected' end,
    'seller_conversion_request', p_request_id::text,
    jsonb_build_object('user_id', v_request.user_id, 'shop_name', v_request.shop_name,
      'decision', p_decision, 'admin_note', nullif(trim(coalesce(p_admin_note, '')), ''))
  );

  return jsonb_build_object('success', true, 'request_id', p_request_id, 'status', p_decision, 'user_id', v_request.user_id);
end;
$$;

revoke all on function public.admin_review_seller_conversion_request(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.admin_review_seller_conversion_request(uuid,text,uuid,text) to service_role;
