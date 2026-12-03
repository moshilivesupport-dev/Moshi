-- Store publication controls for short videos without changing existing records.
alter table public.videos
  add column if not exists visibility text not null default 'public'
    check (visibility in ('public', 'followers', 'private')),
  add column if not exists allow_comments boolean not null default true,
  add column if not exists allow_share boolean not null default true;

-- Keep existing videos public; is_public remains a fast feed filter.
update public.videos
set visibility = case when is_public then 'public' else 'private' end
where visibility is distinct from case when is_public then 'public' else 'private' end;

drop policy if exists "Public videos are viewable by everyone" on public.videos;
create policy "Videos visible according to publication settings"
  on public.videos
  for select
  using (
    user_id = auth.uid()
    or visibility = 'public'
    or (
      visibility = 'followers'
      and exists (
        select 1
        from public.follows f
        where f.follower_id = auth.uid()
          and f.following_id = videos.user_id
      )
    )
  );
