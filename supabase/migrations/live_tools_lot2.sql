-- Moshi Live, lot 2 : réglages, sondages, questions, couvertures.
-- À exécuter une fois dans l'éditeur SQL de Supabase. Sans danger si relancé.
-- Hypothèse : lives.id est de type uuid. Sinon, remplace « uuid » par le bon type pour live_id.

-- 1) Réglages du live (commentaires, mots interdits, mode lent, coupés, bloqués, épinglé, sondage, catégorie…)
alter table public.lives add column if not exists settings jsonb not null default '{}'::jsonb;

-- 2) Votes des sondages (un vote par spectateur et par sondage)
create table if not exists public.live_poll_votes (
  live_id uuid not null references public.lives(id) on delete cascade,
  poll_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_id text not null,
  created_at timestamptz not null default now(),
  primary key (live_id, poll_id, user_id)
);
alter table public.live_poll_votes enable row level security;
drop policy if exists "live_poll_votes_select" on public.live_poll_votes;
create policy "live_poll_votes_select" on public.live_poll_votes for select to authenticated using (true);
drop policy if exists "live_poll_votes_insert" on public.live_poll_votes;
create policy "live_poll_votes_insert" on public.live_poll_votes for insert to authenticated with check (user_id = auth.uid());

-- 3) Questions des spectateurs
create table if not exists public.live_questions (
  id uuid primary key default gen_random_uuid(),
  live_id uuid not null references public.lives(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 200),
  answered boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists live_questions_live_idx on public.live_questions (live_id, created_at);
alter table public.live_questions enable row level security;
drop policy if exists "live_questions_select" on public.live_questions;
create policy "live_questions_select" on public.live_questions for select to authenticated using (true);
drop policy if exists "live_questions_insert" on public.live_questions;
create policy "live_questions_insert" on public.live_questions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "live_questions_update_host" on public.live_questions;
create policy "live_questions_update_host" on public.live_questions for update to authenticated
  using (exists (select 1 from public.lives l where l.id = live_id and l.host_id = auth.uid()))
  with check (exists (select 1 from public.lives l where l.id = live_id and l.host_id = auth.uid()));

-- 4) Temps réel
do $$
begin
  begin alter publication supabase_realtime add table public.live_poll_votes; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.live_questions; exception when duplicate_object then null; end;
end $$;

-- 5) Application côté base des règles de commentaires (le client ne suffit pas : on peut le contourner)
create or replace function public.enforce_live_message_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  l record;
  s jsonb;
  perm text;
  slow int;
  last_at timestamptz;
  word text;
begin
  select host_id, coalesce(settings, '{}'::jsonb) as settings into l from public.lives where id = new.live_id;
  if not found or new.user_id = l.host_id then
    return new;
  end if;
  s := l.settings;

  -- Les modérateurs ne sont pas soumis aux règles.
  if exists (
    select 1 from public.live_moderators m
    where m.live_id = new.live_id
      and (to_jsonb(m)->>'user_id' = new.user_id::text or to_jsonb(m)->>'moderator_id' = new.user_id::text)
  ) then
    return new;
  end if;

  if (s->'blocked') @> jsonb_build_array(jsonb_build_object('id', new.user_id::text)) then
    raise exception 'Tu as été bloqué de ce live.';
  end if;
  if (s->'muted') @> jsonb_build_array(jsonb_build_object('id', new.user_id::text)) then
    raise exception 'L’hôte a désactivé tes commentaires.';
  end if;

  perm := coalesce(s->>'commentPermission', 'everyone');
  if perm = 'nobody' then
    raise exception 'Les commentaires sont désactivés pour ce live.';
  end if;
  if perm = 'followers' and not exists (
    select 1 from public.follows f where f.follower_id = new.user_id and f.following_id = l.host_id
  ) then
    raise exception 'Seuls les abonnés peuvent commenter ce live.';
  end if;

  slow := coalesce((s->>'slowModeSeconds')::int, 0);
  if slow > 0 then
    select max(created_at) into last_at from public.live_messages where live_id = new.live_id and user_id = new.user_id;
    if last_at is not null and now() - last_at < make_interval(secs => slow) then
      raise exception 'Mode lent : attends quelques secondes avant de recommenter.';
    end if;
  end if;

  for word in select jsonb_array_elements_text(coalesce(s->'bannedWords', '[]'::jsonb)) loop
    if btrim(word) <> '' and position(lower(btrim(word)) in lower(new.content)) > 0 then
      raise exception 'Ce commentaire contient un mot interdit.';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists live_messages_enforce_rules on public.live_messages;
create trigger live_messages_enforce_rules
  before insert on public.live_messages
  for each row execute function public.enforce_live_message_rules();

-- 6) Couvertures de live
insert into storage.buckets (id, name, public) values ('live-covers', 'live-covers', true) on conflict (id) do nothing;
drop policy if exists "live_covers_read" on storage.objects;
create policy "live_covers_read" on storage.objects for select using (bucket_id = 'live-covers');
drop policy if exists "live_covers_insert" on storage.objects;
create policy "live_covers_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'live-covers' and (storage.foldername(name))[1] = auth.uid()::text);
