create or replace function public.create_live_session(
  p_title text,
  p_description text default null,
  p_product_id uuid default null,
  p_mode text default 'simple'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_role text;
  v_seller_status text;
  v_live_id uuid;
  v_room_name text;
begin
  if v_user_id is null then
    raise exception 'Authentification requise';
  end if;
  if p_title is null or length(trim(p_title)) < 3 or length(trim(p_title)) > 100 then
    raise exception 'Le titre doit contenir entre 3 et 100 caractères';
  end if;
  if p_description is not null and length(p_description) > 1000 then
    raise exception 'Description trop longue';
  end if;
  if p_mode not in ('simple','vendeur') then
    raise exception 'Mode de live invalide';
  end if;

  select role, seller_status into v_role, v_seller_status
  from public.profiles where id = v_user_id;
  if not found then raise exception 'Profil introuvable'; end if;

  if v_role = 'admin' and not exists (
    select 1 from public.admin_users where user_id = v_user_id
  ) then
    raise exception 'Action administrateur non autorisée';
  end if;

  if p_mode = 'vendeur' and v_role <> 'admin' and (
    v_role not in ('vendeur','seller')
    or coalesce(v_seller_status,'') <> 'approved'
  ) then
    raise exception 'Le live vendeur est réservé aux vendeurs approuvés';
  end if;

  if p_product_id is not null then
    if p_mode <> 'vendeur' then
      raise exception 'Seul un live vendeur peut présenter un produit';
    end if;
    if v_role = 'admin' then
      if not exists (
        select 1 from public.products p
        join public.stores s on s.id = p.store_id
        where p.id = p_product_id
          and p.status = 'active'
          and p.stock > 0
          and s.status = 'active'
      ) then
        raise exception 'Produit introuvable ou boutique inactive';
      end if;
    elsif not exists (
      select 1 from public.products
      where id = p_product_id
        and seller_id = v_user_id
        and status = 'active'
        and stock > 0
    ) then
      raise exception 'Produit introuvable ou non disponible dans ta boutique';
    end if;
  end if;

  v_room_name := 'moshi-' || replace(gen_random_uuid()::text, '-', '');
  insert into public.lives(
    user_id, host_id, title, description, room_name,
    status, started_at, product_id, mode, viewer_count
  )
  values (
    v_user_id, v_user_id, trim(p_title), nullif(trim(coalesce(p_description,'')), ''),
    v_room_name, 'live', now(), p_product_id, p_mode, 0
  )
  returning id into v_live_id;
  return v_live_id;
end;
$function$;