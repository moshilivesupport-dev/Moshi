-- Restore authenticated share/repost actions and add sound favorites.
grant select, insert, delete on public.video_reposts to authenticated;
grant select on public.sounds to anon, authenticated;

create table if not exists public.sound_favorites (
  sound_id uuid not null references public.sounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sound_id, user_id)
);

alter table public.sound_favorites enable row level security;

drop policy if exists sound_favorites_read_own on public.sound_favorites;
drop policy if exists sound_favorites_insert_own on public.sound_favorites;
drop policy if exists sound_favorites_delete_own on public.sound_favorites;

create policy sound_favorites_read_own on public.sound_favorites
  for select to authenticated using (auth.uid() = user_id);
create policy sound_favorites_insert_own on public.sound_favorites
  for insert to authenticated with check (auth.uid() = user_id);
create policy sound_favorites_delete_own on public.sound_favorites
  for delete to authenticated using (auth.uid() = user_id);

grant select, insert, delete on public.sound_favorites to authenticated;

-- Share counters are protected against direct client updates. This RPC is the
-- authenticated, narrow path for incrementing the share counter.
create or replace function public.increment_video_share(p_video_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  new_count bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('moshi.internal_video_update', 'on', true);

  update public.videos
     set share_count = share_count + 1,
         updated_at = now()
   where id = p_video_id
     and status = 'published'
   returning share_count into new_count;

  if new_count is null then
    raise exception 'Video not found';
  end if;

  return new_count;
end;
$function$;

revoke all on function public.increment_video_share(uuid) from public;
grant execute on function public.increment_video_share(uuid) to authenticated;
