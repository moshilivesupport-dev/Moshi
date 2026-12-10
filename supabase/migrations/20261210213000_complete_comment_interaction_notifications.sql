-- Notify video creators, reply authors, mentioned users and comment authors who receive likes.

alter table public.notifications
  drop constraint if exists notifications_type_allowed_check;
alter table public.notifications
  add constraint notifications_type_allowed_check
  check (type = any (array[
    'like','comment','comment_like','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation','seller_application'
  ]));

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
as $function$
declare
  v_category text;
  v_enabled boolean := true;
begin
  if p_user_id is null or p_type not in (
    'like','comment','comment_like','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation'
  ) then
    return;
  end if;

  v_category := case p_type
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'liveReminder'
    when 'live_match_invitation' then 'liveInvitations'
    when 'order' then 'orders'
    when 'gift' then 'gifts'
    when 'follow' then 'followers'
    when 'like' then 'videoLikes'
    when 'comment' then 'comments'
    when 'comment_like' then 'comments'
    when 'video_repost' then 'videoReposts'
    when 'story_like' then 'storyLikes'
    when 'video_promotion' then 'promotions'
    when 'coin_topup' then 'wallet'
    when 'coin_topup_refund' then 'wallet'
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
$function$;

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
    when 'comment_like' then 'comments'
    when 'video_repost' then 'videoReposts'
    when 'story_like' then 'storyLikes'
    when 'video_promotion' then 'promotions'
    when 'coin_topup' then 'wallet'
    when 'coin_topup_refund' then 'wallet'
    when 'system' then 'security'
    else null
  end;
  if v_category is null then return new; end if;
  select coalesce((s.settings -> 'notifications' ->> v_category)::boolean, true)
    into v_enabled
  from public.user_settings s
  where s.user_id = new.user_id;
  if v_enabled is false then return null; end if;
  return new;
end;
$function$;

create or replace function app_private.notify_video_comment_created()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_owner uuid;
  v_parent_owner uuid;
  v_actor_name text;
  v_mention record;
  v_notified uuid[] := array[]::uuid[];
begin
  select v.user_id into v_owner
  from public.videos v
  where v.id = new.video_id;

  select coalesce(nullif(p.username, ''), nullif(p.full_name, ''), 'Un utilisateur')
    into v_actor_name
  from public.profiles p
  where p.id = new.user_id;

  if v_owner is not null and v_owner <> new.user_id then
    perform app_private.emit_moshi_notification(
      v_owner, new.user_id, 'comment', 'Nouveau commentaire',
      left(coalesce(new.content, 'Un utilisateur a commenté ta vidéo.'), 180),
      '/videos/' || new.video_id::text,
      jsonb_build_object('video_id', new.video_id, 'comment_id', new.id)
    );
    v_notified := array_append(v_notified, v_owner);
  end if;

  if new.parent_comment_id is not null then
    select c.user_id into v_parent_owner
    from public.video_comments c
    where c.id = new.parent_comment_id;

    if v_parent_owner is not null
       and v_parent_owner <> new.user_id
       and not (v_parent_owner = any(v_notified)) then
      perform app_private.emit_moshi_notification(
        v_parent_owner, new.user_id, 'comment', 'Nouvelle réponse à ton commentaire',
        coalesce(v_actor_name, 'Un utilisateur') || ' a répondu à ton commentaire.',
        '/videos/' || new.video_id::text,
        jsonb_build_object('video_id', new.video_id, 'comment_id', new.id, 'parent_comment_id', new.parent_comment_id)
      );
      v_notified := array_append(v_notified, v_parent_owner);
    end if;
  end if;

  -- Mentions are detected from exact @username matches in the comment text.
  for v_mention in
    select distinct p.id, p.username
    from regexp_matches(coalesce(new.content, ''), '@([[:alnum:]_.]{2,30})', 'g') as matches(match)
    join public.profiles p on lower(p.username) = lower(matches.match[1])
    where p.id <> new.user_id
      and not (p.id = any(v_notified))
  loop
    perform app_private.emit_moshi_notification(
      v_mention.id, new.user_id, 'comment', 'Tu as été mentionné dans un commentaire',
      coalesce(v_actor_name, 'Un utilisateur') || ' t’a mentionné dans un commentaire.',
      '/videos/' || new.video_id::text,
      jsonb_build_object('video_id', new.video_id, 'comment_id', new.id, 'mentioned_username', v_mention.username)
    );
    v_notified := array_append(v_notified, v_mention.id);
  end loop;

  return new;
end;
$function$;

create or replace function app_private.notify_video_comment_like_created()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_comment_owner uuid;
  v_video_id uuid;
  v_actor_name text;
begin
  select c.user_id, c.video_id
    into v_comment_owner, v_video_id
  from public.video_comments c
  where c.id = new.comment_id;

  if v_comment_owner is null or v_comment_owner = new.user_id then
    return new;
  end if;

  select coalesce(nullif(p.username, ''), nullif(p.full_name, ''), 'Un utilisateur')
    into v_actor_name
  from public.profiles p
  where p.id = new.user_id;

  perform app_private.emit_moshi_notification(
    v_comment_owner,
    new.user_id,
    'comment_like',
    'J’aime sur ton commentaire',
    coalesce(v_actor_name, 'Un utilisateur') || ' a aimé ton commentaire.',
    '/videos/' || coalesce(new.video_id, v_video_id)::text,
    jsonb_build_object('video_id', coalesce(new.video_id, v_video_id), 'comment_id', new.comment_id)
  );

  return new;
end;
$function$;

drop trigger if exists video_comment_likes_notify_author on public.video_comment_likes;
create trigger video_comment_likes_notify_author
after insert on public.video_comment_likes
for each row execute function app_private.notify_video_comment_like_created();
