-- Harden seller applications and administrative report queues.
-- User-facing reads are limited to the applicant's own status; all queue access
-- and decisions go through the server-side admin API.

alter table public.seller_conversion_requests enable row level security;
alter table public.video_reports enable row level security;
alter table public.video_comment_reports enable row level security;
alter table public.content_reports enable row level security;

drop policy if exists seller_requests_insert_own on public.seller_conversion_requests;
drop policy if exists seller_requests_update_admin on public.seller_conversion_requests;
revoke all on table public.seller_conversion_requests from anon, authenticated;
grant select on table public.seller_conversion_requests to authenticated;
grant select on table public.seller_conversion_requests to service_role;

drop policy if exists seller_requests_select_own_or_admin on public.seller_conversion_requests;
create policy seller_requests_select_own_or_admin
on public.seller_conversion_requests
for select
to authenticated
using ((select auth.uid()) = user_id or (select public.is_admin()));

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
security definer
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
  from public.profiles where id = v_user_id for update;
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

revoke all on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean)
from public, anon;
grant execute on function public.submit_seller_conversion_request(text,text,text,text,text,text,text,text[],boolean)
to authenticated;

grant select on table public.admin_users to service_role;
grant select on table public.profiles to service_role;
grant select on table public.seller_conversion_requests to service_role;
grant select, update on table public.content_reports to service_role;
grant select, update on table public.video_reports to service_role;
grant select, update on table public.video_comment_reports to service_role;

drop policy if exists video_reports_admin_select on public.video_reports;
create policy video_reports_admin_select
on public.video_reports for select to authenticated
using ((select public.is_admin()));

drop policy if exists video_reports_admin_update on public.video_reports;
create policy video_reports_admin_update
on public.video_reports for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists video_comment_reports_admin_select on public.video_comment_reports;
create policy video_comment_reports_admin_select
on public.video_comment_reports for select to authenticated
using ((select public.is_admin()));

drop policy if exists video_comment_reports_admin_update on public.video_comment_reports;
create policy video_comment_reports_admin_update
on public.video_comment_reports for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create index if not exists seller_conversion_requests_status_created_idx
on public.seller_conversion_requests (status, created_at desc);
create index if not exists seller_conversion_requests_user_created_idx
on public.seller_conversion_requests (user_id, created_at desc);
