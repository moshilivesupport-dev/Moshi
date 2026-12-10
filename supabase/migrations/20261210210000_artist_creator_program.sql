-- Espace Artiste : statut séparé du rôle acheteur/vendeur/admin.
alter table public.profiles
  add column if not exists artist_status text not null default 'none';

alter table public.profiles
  drop constraint if exists profiles_artist_status_check;

alter table public.profiles
  add constraint profiles_artist_status_check
  check (artist_status in ('none', 'pending', 'approved', 'rejected'));

create table if not exists public.artist_conversion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  stage_name text not null,
  genre text not null,
  description text not null,
  portfolio_urls text[] not null default '{}',
  social_links jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  admin_note text,
  constraint artist_stage_name_length check (char_length(trim(stage_name)) between 2 and 100),
  constraint artist_genre_length check (char_length(trim(genre)) between 2 and 80),
  constraint artist_description_length check (char_length(trim(description)) between 20 and 2000),
  constraint artist_portfolio_limit check (cardinality(portfolio_urls) <= 5)
);

create index if not exists artist_conversion_requests_status_created_idx
  on public.artist_conversion_requests(status, created_at desc);
create index if not exists artist_conversion_requests_user_created_idx
  on public.artist_conversion_requests(user_id, created_at desc);
create unique index if not exists artist_conversion_requests_one_pending_per_user_idx
  on public.artist_conversion_requests(user_id)
  where status = 'pending';

alter table public.artist_conversion_requests enable row level security;

drop policy if exists "Users can read their artist requests" on public.artist_conversion_requests;
create policy "Users can read their artist requests"
  on public.artist_conversion_requests for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can submit their artist requests" on public.artist_conversion_requests;
create policy "Users can submit their artist requests"
  on public.artist_conversion_requests for insert
  to authenticated
  with check ((select auth.uid()) = user_id and status = 'pending');

revoke all on public.artist_conversion_requests from anon, authenticated;
grant select on public.artist_conversion_requests to authenticated;
grant insert (user_id, stage_name, genre, description, portfolio_urls, social_links)
  on public.artist_conversion_requests to authenticated;

create or replace function public.submit_artist_conversion_request(
  p_stage_name text,
  p_genre text,
  p_description text,
  p_portfolio_urls text[] default '{}',
  p_social_links jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_request_id uuid;
  v_artist_status text;
  v_urls text[] := coalesce(p_portfolio_urls, '{}');
begin
  if v_user_id is null then raise exception 'Authentification requise'; end if;
  select artist_status into v_artist_status from public.profiles where id = v_user_id;
  if not found then raise exception 'Profil introuvable'; end if;
  if v_artist_status = 'approved' then raise exception 'Ce profil Artiste est déjà validé'; end if;
  if nullif(trim(p_stage_name), '') is null or length(trim(p_stage_name)) not between 2 and 100 then
    raise exception 'Le nom d’artiste doit contenir entre 2 et 100 caractères';
  end if;
  if nullif(trim(p_genre), '') is null or length(trim(p_genre)) > 80 then
    raise exception 'Indique ton domaine artistique';
  end if;
  if nullif(trim(p_description), '') is null or length(trim(p_description)) not between 20 and 2000 then
    raise exception 'La présentation doit contenir entre 20 et 2000 caractères';
  end if;
  if cardinality(v_urls) > 5 then raise exception 'Tu peux joindre au maximum 5 liens de portfolio'; end if;
  if exists (select 1 from unnest(v_urls) as item(url) where item.url !~ '^https://') then
    raise exception 'Les liens du portfolio doivent commencer par https://';
  end if;
  if jsonb_typeof(coalesce(p_social_links, '{}'::jsonb)) <> 'object' then
    raise exception 'Les liens sociaux sont invalides';
  end if;
  if exists (select 1 from public.artist_conversion_requests where user_id = v_user_id and status = 'pending') then
    raise exception 'Une demande Artiste est déjà en attente';
  end if;

  insert into public.artist_conversion_requests(user_id, stage_name, genre, description, portfolio_urls, social_links)
  values (v_user_id, trim(p_stage_name), trim(p_genre), trim(p_description), v_urls, coalesce(p_social_links, '{}'::jsonb))
  returning id into v_request_id;

  update public.profiles set artist_status = 'pending', updated_at = now() where id = v_user_id;
  return v_request_id;
end;
$$;

revoke all on function public.submit_artist_conversion_request(text,text,text,text[],jsonb) from public, anon;
grant execute on function public.submit_artist_conversion_request(text,text,text,text[],jsonb) to authenticated;

create or replace function public.admin_review_artist_conversion_request(
  p_request_id uuid,
  p_decision text,
  p_admin_id uuid,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.artist_conversion_requests%rowtype;
begin
  if not exists (select 1 from public.admin_users where user_id = p_admin_id) then
    raise exception 'Accès administrateur refusé';
  end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'Décision invalide'; end if;
  if p_admin_note is not null and length(p_admin_note) > 1000 then raise exception 'La note administrative est trop longue'; end if;

  select * into v_request from public.artist_conversion_requests where id = p_request_id for update;
  if not found then raise exception 'Demande Artiste introuvable'; end if;
  if v_request.status <> 'pending' then raise exception 'Cette demande Artiste a déjà été traitée'; end if;

  update public.artist_conversion_requests
     set status = p_decision,
         admin_note = nullif(trim(coalesce(p_admin_note, '')), ''),
         reviewed_at = now(),
         reviewed_by = p_admin_id,
         updated_at = now()
   where id = p_request_id;

  update public.profiles
     set artist_status = p_decision, updated_at = now()
   where id = v_request.user_id;

  insert into public.admin_activity_logs(admin_id, action, target_type, target_id, details)
  values (
    p_admin_id,
    case when p_decision = 'approved' then 'artist_application_approved' else 'artist_application_rejected' end,
    'artist_conversion_request',
    p_request_id::text,
    jsonb_build_object('user_id', v_request.user_id, 'stage_name', v_request.stage_name, 'genre', v_request.genre, 'decision', p_decision, 'admin_note', nullif(trim(coalesce(p_admin_note, '')), ''))
  );

  return jsonb_build_object('success', true, 'request_id', p_request_id, 'status', p_decision, 'user_id', v_request.user_id);
end;
$$;

revoke all on function public.admin_review_artist_conversion_request(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.admin_review_artist_conversion_request(uuid,text,uuid,text) to service_role;

-- Le statut Artiste ne peut être activé par le client : seule la RPC de revue serveur le modifie.
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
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

    if new.artist_status is distinct from old.artist_status
       and not (
         new.artist_status = 'pending'
         and old.artist_status in ('none', 'rejected')
       ) then
      raise exception 'Le statut Artiste ne peut pas être modifié directement';
    end if;
  end if;
  return new;
end;
$$;
