-- Fix: allow trusted internal counter updates while keeping video metadata protected.
-- The authenticated client still cannot change ownership, media URLs, storage keys,
-- duration, status transitions, or the protected counters directly.

create or replace function public.moshi_guard_video_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if auth.uid() is null
     or public.is_admin()
     or pg_trigger_depth() > 1
     or current_setting('moshi.internal_video_update', true) = 'on' then
    new.updated_at := now();
    return new;
  end if;

  if new.user_id is distinct from old.user_id
    or new.url is distinct from old.url
    or new.storage_provider is distinct from old.storage_provider
    or new.storage_key is distinct from old.storage_key
    or new.duration_seconds is distinct from old.duration_seconds
    or new.view_count is distinct from old.view_count
    or new.like_count is distinct from old.like_count
    or new.comment_count is distinct from old.comment_count then
    raise exception 'Protected video fields cannot be changed';
  end if;

  if new.status is distinct from old.status
    and not (old.status in ('published','hidden') and new.status in ('published','hidden')) then
    raise exception 'Invalid video status transition';
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

create or replace function public.moshi_sync_video_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_video uuid;
begin
  perform set_config('moshi.internal_video_update', 'on', true);

  if tg_table_name = 'video_likes' then
    target_video := case when tg_op = 'DELETE' then old.video_id else new.video_id end;
    update public.videos
       set like_count = (select count(*) from public.video_likes where video_id = target_video),
           updated_at = now()
     where id = target_video;
  elsif tg_table_name = 'video_comments' then
    target_video := case when tg_op = 'DELETE' then old.video_id else new.video_id end;
    update public.videos
       set comment_count = (select count(*) from public.video_comments where video_id = target_video),
           updated_at = now()
     where id = target_video;
  end if;
  return null;
end;
$function$;

create or replace function public.increment_video_view(vid_id uuid)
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
     set view_count = view_count + 1,
         updated_at = now()
   where id = vid_id
     and status = 'published'
   returning view_count into new_count;

  if new_count is null then
    raise exception 'Video not found';
  end if;
  return new_count;
end;
$function$;

-- The feed needs these tables; RLS policies already restrict each row to its owner.
grant select, insert, update on public.video_view_history to authenticated;
grant select, insert, update on public.video_hidden to authenticated;
