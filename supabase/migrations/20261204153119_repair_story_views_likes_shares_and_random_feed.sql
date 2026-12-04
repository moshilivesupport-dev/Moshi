-- Repair story view access, add story likes, and retain shared-video attribution.
grant select, insert on table public.story_views to authenticated;

create table if not exists public.story_likes (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

create index if not exists story_likes_user_idx on public.story_likes(user_id, created_at desc);
create index if not exists story_likes_story_idx on public.story_likes(story_id);

alter table public.story_likes enable row level security;

drop policy if exists story_likes_read_authenticated on public.story_likes;
drop policy if exists story_likes_insert_self on public.story_likes;
drop policy if exists story_likes_delete_self on public.story_likes;

create policy story_likes_read_authenticated
  on public.story_likes for select to authenticated
  using (true);

create policy story_likes_insert_self
  on public.story_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.stories s
      where s.id = story_id
        and s.expires_at > now()
        and s.user_id <> (select auth.uid())
    )
  );

create policy story_likes_delete_self
  on public.story_likes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, delete on table public.story_likes to authenticated;

alter table public.stories
  add column if not exists source_video_id uuid
  references public.videos(id) on delete set null;

create index if not exists stories_source_video_idx
  on public.stories(source_video_id)
  where source_video_id is not null;

create or replace function public.get_random_public_videos(p_limit integer default 60)
returns setof public.videos
language sql
stable
security invoker
set search_path = public
as $$
  select v.*
  from public.videos v
  where v.status = 'published'
    and v.is_public = true
    and v.product_id is null
  order by random()
  limit greatest(1, least(coalesce(p_limit, 60), 100));
$$;

grant execute on function public.get_random_public_videos(integer) to anon, authenticated;
