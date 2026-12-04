-- Migration 020: isolate TEST shops and guarantee their products stay private drafts.
-- This migration is separate from video migration 011 and is NOT applied automatically.

-- Preserve the existing signup trigger function for a true rollback.
create table if not exists app_private._migration_020_function_backup (
  function_name text primary key,
  function_definition text not null
);
revoke all on table app_private._migration_020_function_backup from public, anon, authenticated, service_role;

insert into app_private._migration_020_function_backup(function_name, function_definition)
values (
  'public.handle_new_user()',
  pg_get_functiondef('public.handle_new_user()'::regprocedure)
)
on conflict (function_name) do nothing;

-- A signup may request the seller role, but user metadata can never approve it.
-- New seller accounts start pending; an administrator must approve them.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $handle_new_user$
declare
  requested_role text;
  assigned_role text;
  is_existing_admin boolean := false;
begin
  requested_role := lower(coalesce(
    new.raw_user_meta_data->>'role',
    new.raw_user_meta_data->>'user_role',
    'acheteur'
  ));

  if requested_role in ('vendeur', 'seller', 'vendor', 'merchant', 'pro') then
    assigned_role := 'vendeur';
  else
    assigned_role := 'acheteur';
  end if;

  select exists (
    select 1 from public.admin_users
    where lower(email) = lower(new.email)
  ) into is_existing_admin;

  if is_existing_admin then
    assigned_role := 'admin';
  end if;

  insert into public.profiles (
    id, username, full_name, role, seller_status
  )
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'username', ''),
    nullif(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), ''),
    assigned_role,
    case when assigned_role = 'vendeur' then 'pending' else 'none' end
  )
  on conflict (id) do nothing;

  insert into public.wallets(user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  if is_existing_admin then
    update auth.users
       set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
     where id = new.id;

    update public.admin_users
       set user_id = new.id
     where lower(email) = lower(new.email);
    if not found then
      insert into public.admin_users(user_id, email)
      values (new.id, lower(new.email))
      on conflict (user_id) do nothing;
    end if;
  end if;

  return new;
end;
$handle_new_user$;

alter table public.stores
  add column if not exists is_test_store boolean not null default false;

comment on column public.stores.is_test_store is
  'True only for isolated test shops. Their products are always draft and the shop stays pending.';

-- Permit only trusted database roles (SQL Editor / server-side privileged client)
-- to assign test roles. Authenticated clients still cannot self-promote.
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = public
as $profile_guard$
begin
  if current_user not in ('postgres', 'service_role') and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Le rôle du compte ne peut pas être modifié directement';
    end if;
    if new.seller_status is distinct from old.seller_status
       and not (old.seller_status = 'none' and new.seller_status = 'pending') then
      raise exception 'Le statut vendeur ne peut pas être modifié directement';
    end if;
  end if;
  return new;
end;
$profile_guard$;

create or replace function public.guard_test_store()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Authenticated clients cannot create, remove, or change the test marker.
  if session_user <> 'postgres' then
    if old.is_test_store is distinct from new.is_test_store then
      raise exception 'TEST_STORE_FLAG_PROTECTED';
    end if;

    -- API clients, including server-side privileged requests, cannot publish a TEST shop.
    if old.is_test_store then
      new.is_test_store := true;
      new.status := 'pending';
      if new.name !~* '^TEST([[:space:]:—-]|$)' then
        new.name := 'TEST — ' || new.name;
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_test_store() from public, anon, authenticated;

drop trigger if exists guard_test_store on public.stores;
create trigger guard_test_store
before update on public.stores
for each row execute function public.guard_test_store();

-- Keep every product attached to a TEST shop private, including later edits.
create or replace function public.guard_test_store_products()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $test_products$
declare
  v_is_test_store boolean := false;
begin
  select coalesce(is_test_store, false)
    into v_is_test_store
    from public.stores
   where id = new.store_id;

  if v_is_test_store then
    new.status := 'draft';
    if new.title !~* '^TEST([[:space:]:—-]|$)' then
      new.title := 'TEST — ' || new.title;
    end if;
    if coalesce(new.description, '') !~* '^\[TEST\]' then
      new.description := '[TEST] ' || coalesce(new.description, '');
    end if;
  end if;

  return new;
end;
$test_products$;

revoke all on function public.guard_test_store_products() from public, anon, authenticated;

drop trigger if exists guard_test_store_products on public.products;
create trigger guard_test_store_products
before insert or update on public.products
for each row execute function public.guard_test_store_products();

create or replace function public.create_product_secure(
  p_actor_id uuid, p_shop_id uuid, p_name text, p_description text,
  p_category_id uuid, p_price_fcfa bigint, p_promo_price_fcfa bigint,
  p_promo_start timestamptz, p_promo_end timestamptz, p_stock integer,
  p_images jsonb, p_variants jsonb, p_publish boolean
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_shop public.stores%rowtype;
  v_product_id uuid;
  v_image_count integer;
  v_is_test_store boolean := false;
  v_product_name text;
  v_product_description text;
begin
  select role into v_role from public.profiles where id = p_actor_id;
  if v_role is null then raise exception 'PROFILE_NOT_FOUND'; end if;
  if v_role not in ('seller','vendeur','admin') then raise exception 'FORBIDDEN'; end if;
  if p_name is null or char_length(btrim(p_name)) < 3 or char_length(btrim(p_name)) > 120 then raise exception 'INVALID_NAME'; end if;
  if p_description is null or char_length(btrim(p_description)) < 10 or char_length(btrim(p_description)) > 2000 then raise exception 'INVALID_DESCRIPTION'; end if;
  if p_price_fcfa is null or p_price_fcfa <= 0 then raise exception 'INVALID_PRICE'; end if;
  if p_promo_price_fcfa is not null and (p_promo_price_fcfa <= 0 or p_promo_price_fcfa >= p_price_fcfa) then raise exception 'INVALID_PROMO_PRICE'; end if;
  if p_stock is null or p_stock < 0 then raise exception 'INVALID_STOCK'; end if;
  if p_promo_start is not null and p_promo_end is not null and p_promo_end <= p_promo_start then raise exception 'INVALID_PROMO_DATES'; end if;
  if jsonb_typeof(coalesce(p_images, 'null'::jsonb)) <> 'array' then raise exception 'INVALID_IMAGES'; end if;
  v_image_count := jsonb_array_length(p_images);
  if v_image_count < 1 or v_image_count > 8 then raise exception 'INVALID_IMAGES'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_images) as img(value)
    where nullif(img.value->>'url','') is null
       or nullif(img.value->>'key','') is null
       or (img.value->>'key') !~ ('^products/' || p_actor_id::text || '/[a-f0-9-]{36}\.(jpg|png|webp)$')
  ) then raise exception 'INVALID_IMAGE_ENTRY'; end if;
  if jsonb_typeof(coalesce(p_variants, '[]'::jsonb)) <> 'array' then raise exception 'INVALID_VARIANTS'; end if;

  if v_role = 'admin' then
    if p_shop_id is null then raise exception 'SHOP_REQUIRED'; end if;
    select * into v_shop from public.stores where id = p_shop_id;
  else
    select * into v_shop from public.stores where owner_id = p_actor_id order by created_at asc limit 1;
  end if;
  if v_shop.id is null then raise exception 'SHOP_NOT_FOUND'; end if;
  if v_role <> 'admin' and v_shop.owner_id <> p_actor_id then raise exception 'FORBIDDEN'; end if;

  v_is_test_store := coalesce(v_shop.is_test_store, false);
  v_product_name := btrim(p_name);
  v_product_description := btrim(p_description);

  if v_is_test_store then
    if v_product_name !~* '^TEST([[:space:]:—-]|$)' then
      v_product_name := 'TEST — ' || v_product_name;
    end if;
    v_product_description := '[TEST] ' || v_product_description;
  end if;

  if char_length(v_product_name) > 120 then raise exception 'INVALID_NAME'; end if;

  insert into public.products(
    seller_id, store_id, category_id, title, description, price, currency,
    stock, images, status, promo_price_fcfa, promo_start, promo_end, created_by
  ) values (
    v_shop.owner_id, v_shop.id, p_category_id, v_product_name, v_product_description,
    p_price_fcfa, 'XOF', p_stock, p_images,
    case when v_is_test_store then 'draft'
         when p_publish then case when p_stock = 0 then 'out_of_stock' else 'active' end
         else 'draft' end,
    p_promo_price_fcfa, p_promo_start, p_promo_end, p_actor_id
  ) returning id into v_product_id;

  insert into public.product_images(product_id, url, storage_key, position)
  select v_product_id, img.value->>'url', img.value->>'key', img.ordinality - 1
  from jsonb_array_elements(p_images) with ordinality as img(value, ordinality);

  if jsonb_array_length(coalesce(p_variants, '[]'::jsonb)) > 0 then
    insert into public.product_variants(product_id, label, options, stock)
    select v_product_id, variant.value->>'label', coalesce(variant.value->'options','[]'::jsonb), coalesce((variant.value->>'stock')::integer,0)
    from jsonb_array_elements(p_variants) as variant(value);
  end if;

  if v_role = 'admin' then
    insert into public.audit_log(actor_id, action, product_id, shop_id, details)
    values (p_actor_id, 'product_created_for_shop', v_product_id, v_shop.id,
      jsonb_build_object(
        'name', v_product_name,
        'published', case when v_is_test_store then false else p_publish end,
        'test_store', v_is_test_store
      ));
  end if;
  return v_product_id;
end;
$$;

revoke all on function public.create_product_secure(uuid,uuid,text,text,uuid,bigint,bigint,timestamptz,timestamptz,integer,jsonb,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.create_product_secure(uuid,uuid,text,text,uuid,bigint,bigint,timestamptz,timestamptz,integer,jsonb,jsonb,boolean) to service_role;
