-- Moshi LIVE: corriger les privilèges SQL et les politiques RLS des questions.
-- Idempotent : peut être rejoué sans supprimer les questions existantes.

alter table public.live_questions enable row level security;

-- Les privilèges SQL et RLS sont deux contrôles distincts.
-- authenticated doit pouvoir appeler le Data API; RLS limite ensuite les lignes.
revoke all on table public.live_questions from anon;
grant usage on schema public to authenticated, service_role;
grant select, insert, update on table public.live_questions to authenticated;
grant all on table public.live_questions to service_role;

-- Le serveur utilise service_role pour vérifier/créer les demandes d'invités.
-- Le rôle authentifié doit pouvoir lire sa demande et les demandes qu'il gère
-- (politiques RLS live_guest_requests_participants).
revoke all on table public.live_guest_requests from anon;
grant select on table public.live_guest_requests to authenticated;
grant select, insert, update on table public.live_guest_requests to service_role;

create index if not exists live_questions_live_idx
  on public.live_questions (live_id, created_at);

drop policy if exists "live_questions_select" on public.live_questions;
create policy "live_questions_select"
  on public.live_questions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.lives l
      where l.id = live_questions.live_id
        and (
          l.host_id = (select auth.uid())
          or exists (
            select 1
            from public.live_moderators m
            where m.live_id = l.id
              and m.moderator_id = (select auth.uid())
          )
        )
    )
  );

drop policy if exists "live_questions_insert" on public.live_questions;
create policy "live_questions_insert"
  on public.live_questions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.lives l
      where l.id = live_questions.live_id
        and l.status = 'live'
    )
  );

drop policy if exists "live_questions_update_host" on public.live_questions;
create policy "live_questions_update_host"
  on public.live_questions
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.lives l
      where l.id = live_questions.live_id
        and l.host_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.lives l
      where l.id = live_questions.live_id
        and l.host_id = (select auth.uid())
    )
  );

-- Maintenir les événements Realtime disponibles pour le panneau de questions.
do $$
begin
  begin
    alter publication supabase_realtime add table public.live_questions;
  exception
    when duplicate_object then null;
  end;
end
$$;
