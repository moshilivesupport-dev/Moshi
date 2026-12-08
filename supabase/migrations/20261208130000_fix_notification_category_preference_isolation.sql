create or replace function public.apply_moshi_notification_preferences()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_category text;
  v_enabled boolean;
begin
  v_category := case lower(coalesce(new.type, ''))
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'liveReminder'
    when 'live_match_invitation' then 'liveInvitations'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'videoLikes'
    when 'comment' then 'comments'
    when 'video_repost' then 'videoReposts'
    when 'story_like' then 'storyLikes'
    when 'video_promotion' then 'promotions'
    when 'coin_topup' then 'wallet'
    when 'coin_topup_refund' then 'wallet'
    when 'system' then 'security'
    else null
  end;

  if v_category is null then
    return new;
  end if;

  select coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
    into v_enabled
  from public.user_settings s
  where s.user_id = new.user_id;

  if v_enabled is false then
    return null;
  end if;

  return new;
end;
$function$;

revoke all on function public.apply_moshi_notification_preferences() from public, anon, authenticated;
