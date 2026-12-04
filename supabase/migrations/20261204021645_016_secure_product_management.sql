-- Moshi product management: additive schema and service-role-only transaction.
alter table public.products
  add column if not exists promo_price_fcfa bigint,
  add column if not exists promo_start timestamptz,
  add column if not exists promo_end timestamptz,
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  url text not null,
  storage_key text not null,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  unique(product_id, position)
);
create index if not exists product_images_product_position_idx
  on public.product_images(product_id, position);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  label text not null,
  options jsonb not null default '[]'::jsonb,
  stock integer not null default 0 check (stock >= 0),
  created_at timestamptz not null default now()
);
create index if not exists product_variants_product_idx
  on public.product_variants(product_id);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  product_id uuid references public.products(id) on delete set null,
  shop_id uuid references public.stores(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_actor_created_idx
  on public.audit_log(actor_id, created_at desc);
create index if not exists audit_log_shop_created_idx
  on public.audit_log(shop_id, created_at desc);

alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.audit_log enable row level security;

drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select using (
    exists (
      select 1 from public.products p
      where p.id = product_id and (
        p.status = 'active' or p.seller_id = auth.uid() or public.is_admin()
      )
    )
  );

drop policy if exists product_variants_public_read on public.product_variants;
create policy product_variants_public_read on public.product_variants
  for select using (
    exists (
      select 1 from public.products p
      where p.id = product_id and (
        p.status = 'active' or p.seller_id = auth.uid() or public.is_admin()
      )
    )
  );

drop policy if exists audit_log_admin_read on public.audit_log;
create policy audit_log_admin_read on public.audit_log
  for select using (public.is_admin());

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
begin
  select role into v_role from public.profiles where id = p_actor_id;
  if v_role is null then raise exception 'PROFILE_NOT_FOUND'; end if;
  if v_role not in ('seller','vendeur','admin') then raise exception 'FORBIDDEN'; end if;
  if p_name is null or char_length(btrim(p_name)) < 3 or char_length(btrim(p_name)) > 120 then raise exception 'INVALID_NAME'; end if;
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
       or (img.value->>'key') !~ '^products/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$'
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

  insert into public.products(
    seller_id, store_id, category_id, title, description, price, currency,
    stock, images, status, promo_price_fcfa, promo_start, promo_end, created_by
  ) values (
    v_shop.owner_id, v_shop.id, p_category_id, btrim(p_name), nullif(btrim(p_description),''),
    p_price_fcfa, 'XOF', p_stock, p_images,
    case when p_publish then case when p_stock = 0 then 'out_of_stock' else 'active' end else 'draft' end,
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
      jsonb_build_object('name', btrim(p_name), 'published', p_publish));
  end if;
  return v_product_id;
end;
$$;

revoke all on function public.create_product_secure(uuid,uuid,text,text,uuid,bigint,bigint,timestamptz,timestamptz,integer,jsonb,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.create_product_secure(uuid,uuid,text,text,uuid,bigint,bigint,timestamptz,timestamptz,integer,jsonb,jsonb,boolean) to service_role;
