-- Keep seller submission on SECURITY INVOKER. The INSERT policy and
-- BEFORE INSERT guard enforce the same validation even if a client skips the RPC.

create or replace function public.guard_seller_conversion_request_insert()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_seller_status text;
  v_images text[] := coalesce(new.sample_product_images, '{}');
begin
  if v_user_id is null or new.user_id is distinct from v_user_id then
    raise exception 'Authentification requise';
  end if;

  select role, seller_status into v_role, v_seller_status
  from public.profiles
  where id = v_user_id
  for update;

  if not found then raise exception 'Profil introuvable'; end if;
  if v_role <> 'acheteur' or v_seller_status = 'approved' then
    raise exception 'Ce compte ne peut pas demander une conversion vendeur';
  end if;

  if new.status <> 'pending'
     or new.reviewed_at is not null
     or new.reviewed_by is not null
     or new.admin_note is not null then
    raise exception 'Une candidature doit être déposée en attente et sans décision administrative';
  end if;

  if nullif(trim(new.shop_name), '') is null or length(trim(new.shop_name)) > 100
     or nullif(trim(new.business_description), '') is null or length(trim(new.business_description)) > 1500
     or nullif(trim(new.country), '') is null or length(trim(new.country)) > 80
     or nullif(trim(new.city), '') is null or length(trim(new.city)) > 100
     or nullif(trim(new.category), '') is null or length(trim(new.category)) > 100
     or nullif(trim(new.products_description), '') is null or length(trim(new.products_description)) > 3000 then
    raise exception 'Certains champs obligatoires sont manquants ou trop longs';
  end if;

  if new.product_source is not null and length(trim(new.product_source)) > 500 then
    raise exception 'La provenance des produits ne doit pas dépasser 500 caractères';
  end if;
  if cardinality(v_images) > 4 then raise exception 'Tu peux joindre au maximum 4 photos de produits'; end if;
  if exists (select 1 from unnest(v_images) as img(url) where img.url !~ '^https://') then
    raise exception 'Les photos doivent être des liens HTTPS valides';
  end if;
  if new.legal_compliance_confirmed is distinct from true then
    raise exception 'Tu dois confirmer le respect des règles de vente de Moshi';
  end if;
  if exists (
    select 1 from public.seller_conversion_requests
    where user_id = v_user_id and status = 'pending'
  ) then
    raise exception 'Une demande est déjà en attente';
  end if;

  new.sample_product_images := v_images;
  update public.profiles
  set seller_status = 'pending', updated_at = now()
  where id = v_user_id;

  return new;
end;
$$;

drop trigger if exists seller_conversion_requests_guard_insert
on public.seller_conversion_requests;
create trigger seller_conversion_requests_guard_insert
before insert on public.seller_conversion_requests
for each row execute function public.guard_seller_conversion_request_insert();

-- Re-enable INSERT only; RLS and the trigger constrain it to a valid own request.
grant insert on table public.seller_conversion_requests to authenticated;
drop policy if exists seller_requests_insert_own on public.seller_conversion_requests;
create policy seller_requests_insert_own
on public.seller_conversion_requests
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'pending'
  and reviewed_at is null
  and reviewed_by is null
  and admin_note is null
);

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
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id uuid;
begin
  if v_user_id is null then raise exception 'Authentification requise'; end if;

  insert into public.seller_conversion_requests (
    user_id, status, shop_name, business_description, country, city,
    category, products_description, product_source, sample_product_images,
    legal_compliance_confirmed, reviewed_at, reviewed_by, admin_note
  ) values (
    v_user_id, 'pending', trim(p_shop_name), trim(p_business_description),
    trim(p_country), trim(p_city), trim(p_category), trim(p_products_description),
    nullif(trim(coalesce(p_product_source, '')), ''),
    coalesce(p_sample_product_images, '{}'),
    p_legal_compliance_confirmed, null, null, null
  )
  returning id into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean)
from public, anon;
grant execute on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean)
to authenticated;
