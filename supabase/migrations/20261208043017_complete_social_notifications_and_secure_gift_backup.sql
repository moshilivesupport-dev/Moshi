-- Complete social notifications, private voice messages, and protect internal gift backup data.
-- Preserve all existing messages, notifications, stories, and user data.

create or replace function app_private.emit_moshi_notification(
  p_user_id uuid,
  p_actor_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_target_url text,
  p_data jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_category text;
  v_enabled boolean := true;
begin
  if p_user_id is null or p_type not in ('like','comment','follow','message','order','gift','live','system','story_like','video_repost','scheduled_live') then
    return;
  end if;

  v_category := case p_type
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'followedLives'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'comments'
    when 'comment' then 'comments'
    when 'video_repost' then 'comments'
    when 'story_like' then 'storyLikes'
    when 'system' then 'security'
  end;

  select coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
    into v_enabled
  from public.user_settings s
  where s.user_id = p_user_id;

  if not coalesce(v_enabled, true) then
    return;
  end if;

  insert into public.notifications(user_id, actor_id, type, title, body, target_url, data)
  values (
    p_user_id, p_actor_id, p_type,
    left(coalesce(nullif(trim(p_title), ''), 'Notification Moshi'), 120),
    left(coalesce(p_body, ''), 500), p_target_url, coalesce(p_data, '{}'::jsonb)
  );
end;
$$;

create or replace function public.apply_moshi_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_category text;
  v_enabled boolean;
begin
  v_category := case lower(coalesce(new.type, ''))
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'followedLives'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'comments'
    when 'comment' then 'comments'
    when 'video_repost' then 'comments'
    when 'story_like' then 'storyLikes'
    when 'system' then 'security'
    else null
  end;
  if v_category is null then return new; end if;
  select coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
    into v_enabled from public.user_settings s where s.user_id = new.user_id;
  if v_enabled is false then return null; end if;
  return new;
end;
$$;

create or replace function app_private.notify_story_like_created()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
declare
  v_owner uuid;
  v_username text;
begin
  select s.user_id into v_owner from public.stories s
  where s.id = new.story_id and s.expires_at > now();
  if v_owner is null or v_owner = new.user_id then return new; end if;
  select coalesce(nullif(p.username, ''), 'Un utilisateur') into v_username
  from public.profiles p where p.id = new.user_id;
  perform app_private.emit_moshi_notification(
    v_owner, new.user_id, 'story_like', 'Nouveau J’aime sur ta story',
    coalesce(v_username, 'Un utilisateur') || ' a aimé ta story',
    '/stories/' || v_owner::text,
    jsonb_build_object('story_id', new.story_id)
  );
  return new;
end;
$$;

drop trigger if exists story_likes_notify_owner on public.story_likes;
create trigger story_likes_notify_owner after insert on public.story_likes
for each row execute function app_private.notify_story_like_created();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
       and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);

alter table public.gifts_catalog_prune_backup_20261206 enable row level security;
revoke all on table public.gifts_catalog_prune_backup_20261206 from anon, authenticated;
