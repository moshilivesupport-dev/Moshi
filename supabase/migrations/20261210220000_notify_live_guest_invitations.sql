-- Persist guest invitations and their responses in the Moshi notification center.

alter table public.notifications
  drop constraint if exists notifications_type_allowed_check;
alter table public.notifications
  add constraint notifications_type_allowed_check
  check (type = any (array[
    'like','comment','comment_like','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation','live_guest_invitation',
    'seller_application'
  ]));

create or replace function app_private.emit_moshi_notification(
  p_user_id uuid,p_actor_id uuid,p_type text,p_title text,p_body text,p_target_url text,p_data jsonb default '{}'::jsonb
)
returns void language plpgsql security definer
set search_path=public,app_private,pg_temp
as $function$
declare v_category text; v_enabled boolean:=true;
begin
  if p_user_id is null or p_type not in (
    'like','comment','comment_like','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation','live_guest_invitation'
  ) then return; end if;
  v_category:=case p_type
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'liveReminder'
    when 'live_match_invitation' then 'liveInvitations'
    when 'live_guest_invitation' then 'liveInvitations'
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
  select coalesce((s.settings->'notifications'->>v_category)::boolean,true)
    into v_enabled from public.user_settings s where s.user_id=p_user_id;
  if not coalesce(v_enabled,true) then return; end if;
  insert into public.notifications(user_id,actor_id,type,title,body,target_url,data)
  values(p_user_id,p_actor_id,p_type,left(coalesce(nullif(trim(p_title),''),'Notification Moshi'),120),
    left(coalesce(p_body,''),500),p_target_url,coalesce(p_data,'{}'::jsonb));
end;
$function$;

create or replace function public.apply_moshi_notification_preferences()
returns trigger language plpgsql security definer
set search_path=public,pg_temp
as $function$
declare v_category text; v_enabled boolean;
begin
  v_category:=case lower(coalesce(new.type,''))
    when 'message' then 'messages'
    when 'live' then 'followedLives'
    when 'scheduled_live' then 'liveReminder'
    when 'live_match_invitation' then 'liveInvitations'
    when 'live_guest_invitation' then 'liveInvitations'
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
  select coalesce((s.settings->'notifications'->>v_category)::boolean,true)
    into v_enabled from public.user_settings s where s.user_id=new.user_id;
  if v_enabled is false then return null; end if;
  return new;
end;
$function$;

create or replace function app_private.notify_live_guest_invitation_created()
returns trigger language plpgsql security definer
set search_path=public,app_private,pg_temp
as $function$
declare v_inviter_name text;
begin
  if new.invitation_type <> 'guest' or new.status <> 'pending' then return new; end if;
  select coalesce(nullif(p.username,''),nullif(p.full_name,''),'Un créateur')
    into v_inviter_name from public.profiles p where p.id=new.inviter_id;
  perform app_private.emit_moshi_notification(
    new.invitee_id,new.inviter_id,'live_guest_invitation',
    'Invitation à rejoindre un live',
    coalesce(v_inviter_name,'Un créateur') || ' t’invite à rejoindre son live comme invité.',
    '/live/' || new.live_id::text,
    jsonb_build_object('invitation_id',new.id,'live_id',new.live_id,'status',new.status)
  );
  return new;
end;
$function$;

drop trigger if exists live_guest_invitation_created_notification on public.live_invitations;
create trigger live_guest_invitation_created_notification
after insert on public.live_invitations
for each row when (new.invitation_type='guest' and new.status='pending')
execute function app_private.notify_live_guest_invitation_created();

create or replace function app_private.notify_match_invitation_response()
returns trigger language plpgsql security definer
set search_path=public,app_private,pg_temp
as $function$
declare
  v_invitee_name text;
  v_title text;
  v_body text;
  v_type text;
begin
  if old.status <> 'pending'
     or new.status not in ('accepted','declined','cancelled')
     or coalesce(new.invitation_type,'') not in ('match','guest')
     or new.inviter_id is null
     or new.inviter_id = new.invitee_id then
    return new;
  end if;

  select coalesce(nullif(p.username,''),nullif(p.full_name,''),'Le créateur')
    into v_invitee_name from public.profiles p where p.id=new.invitee_id;

  if new.invitation_type='guest' then
    v_type:='live_guest_invitation';
    v_title:=case new.status
      when 'accepted' then 'Invitation invité acceptée'
      when 'declined' then 'Invitation invité refusée'
      else 'Invitation invité annulée' end;
    v_body:=case new.status
      when 'accepted' then coalesce(v_invitee_name,'Le créateur') || ' a accepté de rejoindre ton live.'
      when 'declined' then coalesce(v_invitee_name,'Le créateur') || ' a refusé ton invitation à rejoindre le live.'
      else 'Ton invitation à rejoindre le live a été annulée.' end;
  else
    v_type:='live_match_invitation';
    v_title:=case new.status
      when 'accepted' then 'Invitation Match acceptée'
      when 'declined' then 'Invitation Match refusée'
      else 'Invitation Match annulée' end;
    v_body:=case new.status
      when 'accepted' then coalesce(v_invitee_name,'Le créateur') || ' a accepté ton invitation. Tu peux rejoindre le Match.'
      when 'declined' then coalesce(v_invitee_name,'Le créateur') || ' ne peut pas participer à ton Match.'
      else 'Ton invitation Match a été annulée.' end;
  end if;

  perform app_private.emit_moshi_notification(
    new.inviter_id,new.invitee_id,v_type,v_title,v_body,
    case when new.invitation_type='guest' then '/live/' || new.live_id::text
      else '/live/match/' || new.live_id::text end,
    jsonb_build_object('invitation_id',new.id,'live_id',new.live_id,
      'invitation_type',new.invitation_type,'status',new.status)
  );
  return new;
end;
$function$;

drop trigger if exists live_match_invitation_response_notification on public.live_invitations;
create trigger live_match_invitation_response_notification
after update of status on public.live_invitations
for each row
when (old.status='pending' and new.status in ('accepted','declined','cancelled'))
execute function app_private.notify_match_invitation_response();

-- Backfill pending guest invitations and responses that were not previously persisted.
insert into public.notifications(user_id,actor_id,type,title,body,data,target_url)
select li.invitee_id,li.inviter_id,'live_guest_invitation','Invitation à rejoindre un live',
  coalesce(nullif(p.username,''),nullif(p.full_name,''),'Un créateur') || ' t’invite à rejoindre son live comme invité.',
  jsonb_build_object('invitation_id',li.id,'live_id',li.live_id,'status',li.status),
  '/live/' || li.live_id::text
from public.live_invitations li
left join public.profiles p on p.id=li.inviter_id
where li.invitation_type='guest' and li.status='pending'
and not exists(select 1 from public.notifications n where n.user_id=li.invitee_id
  and n.type='live_guest_invitation' and n.data->>'invitation_id'=li.id::text);

insert into public.notifications(user_id,actor_id,type,title,body,data,target_url)
select li.inviter_id,li.invitee_id,'live_guest_invitation',
  case li.status when 'accepted' then 'Invitation invité acceptée' else 'Invitation invité refusée' end,
  case li.status
    when 'accepted' then coalesce(nullif(p.username,''),nullif(p.full_name,''),'Le créateur') || ' a accepté de rejoindre ton live.'
    else coalesce(nullif(p.username,''),nullif(p.full_name,''),'Le créateur') || ' a refusé ton invitation à rejoindre le live.'
  end,
  jsonb_build_object('invitation_id',li.id,'live_id',li.live_id,'invitation_type','guest','status',li.status),
  '/live/' || li.live_id::text
from public.live_invitations li
left join public.profiles p on p.id=li.invitee_id
where li.invitation_type='guest' and li.status in ('accepted','declined')
and not exists(select 1 from public.notifications n where n.user_id=li.inviter_id
  and n.type='live_guest_invitation' and n.data->>'invitation_id'=li.id::text);
