-- Include match invitation notifications and respect a dedicated user preference.
alter table public.notifications drop constraint if exists notifications_type_allowed_check;
alter table public.notifications add constraint notifications_type_allowed_check
check (type = any (array[
  'like'::text, 'comment'::text, 'follow'::text, 'message'::text,
  'order'::text, 'gift'::text, 'live'::text, 'system'::text,
  'story_like'::text, 'video_repost'::text, 'scheduled_live'::text,
  'video_promotion'::text, 'coin_topup'::text, 'coin_topup_refund'::text,
  'live_match_invitation'::text
]));

create or replace function app_private.emit_moshi_notification(
  p_user_id uuid, p_actor_id uuid, p_type text, p_title text, p_body text,
  p_target_url text, p_data jsonb default '{}'::jsonb
)
returns void language plpgsql security definer
set search_path = public, app_private, pg_temp
as $$
declare v_category text; v_enabled boolean := true;
begin
  if p_user_id is null or p_type not in (
    'like','comment','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation'
  ) then return; end if;
  v_category := case p_type
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'followedLives'
    when 'live_match_invitation' then 'liveInvitations'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'videoLikes'
    when 'comment' then 'comments'
    when 'video_repost' then 'comments'
    when 'story_like' then 'storyLikes'
    when 'video_promotion' then 'promotions'
    when 'coin_topup' then 'wallet'
    when 'coin_topup_refund' then 'wallet'
    when 'system' then 'security'
  end;
  select case when v_category = 'videoLikes'
    then coalesce((s.settings -> 'notifications' ->> 'videoLikes')::boolean,
                  (s.settings -> 'notifications' ->> 'comments')::boolean, true)
    else coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
  end into v_enabled from public.user_settings s where s.user_id = p_user_id;
  if not coalesce(v_enabled, true) then return; end if;
  insert into public.notifications(user_id, actor_id, type, title, body, target_url, data)
  values (p_user_id, p_actor_id, p_type,
    left(coalesce(nullif(trim(p_title), ''), 'Notification Moshi'), 120),
    left(coalesce(p_body, ''), 500), p_target_url, coalesce(p_data, '{}'::jsonb));
end;
$$;

create or replace function public.apply_moshi_notification_preferences()
returns trigger language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_category text; v_enabled boolean;
begin
  v_category := case lower(coalesce(new.type, ''))
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'followedLives'
    when 'live_match_invitation' then 'liveInvitations'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'videoLikes'
    when 'comment' then 'comments'
    when 'video_repost' then 'comments'
    when 'story_like' then 'storyLikes'
    when 'video_promotion' then 'promotions'
    when 'coin_topup' then 'wallet'
    when 'coin_topup_refund' then 'wallet'
    when 'system' then 'security'
    else null
  end;
  if v_category is null then return new; end if;
  select case when v_category = 'videoLikes'
    then coalesce((s.settings -> 'notifications' ->> 'videoLikes')::boolean,
                  (s.settings -> 'notifications' ->> 'comments')::boolean, true)
    else coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
  end into v_enabled from public.user_settings s where s.user_id = new.user_id;
  if v_enabled is false then return null; end if;
  return new;
end;
$$;
