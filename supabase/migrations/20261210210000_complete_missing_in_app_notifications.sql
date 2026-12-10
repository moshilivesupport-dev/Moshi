-- Complete missing in-app notification events without changing existing history.
-- Notifications continue to respect per-user preferences and RLS.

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

-- Tell the inviter whether their Match invitation was accepted or declined.
create or replace function app_private.notify_match_invitation_response()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_invitee_name text;
  v_title text;
  v_body text;
begin
  if old.status <> 'pending'
     or new.status not in ('accepted', 'declined', 'cancelled')
     or new.invitation_type <> 'match'
     or new.inviter_id is null
     or new.inviter_id = new.invitee_id then
    return new;
  end if;

  select coalesce(nullif(p.username, ''), nullif(p.full_name, ''), 'Le créateur')
    into v_invitee_name
  from public.profiles p
  where p.id = new.invitee_id;

  v_title := case new.status
    when 'accepted' then 'Invitation Match acceptée'
    when 'declined' then 'Invitation Match refusée'
    else 'Invitation Match annulée'
  end;
  v_body := case new.status
    when 'accepted' then coalesce(v_invitee_name, 'Le créateur') || ' a accepté ton invitation. Tu peux rejoindre le Match.'
    when 'declined' then coalesce(v_invitee_name, 'Le créateur') || ' ne peut pas participer à ton Match.'
    else 'Ton invitation Match a été annulée.'
  end;

  perform app_private.emit_moshi_notification(
    new.inviter_id,
    new.invitee_id,
    'live_match_invitation',
    v_title,
    v_body,
    '/live/match/' || new.live_id::text,
    jsonb_build_object(
      'invitation_id', new.id,
      'live_id', new.live_id,
      'status', new.status
    )
  );
  return new;
end;
$function$;

drop trigger if exists live_match_invitation_response_notification on public.live_invitations;
create trigger live_match_invitation_response_notification
after update of status on public.live_invitations
for each row
when (old.status = 'pending' and new.status in ('accepted', 'declined', 'cancelled'))
execute function app_private.notify_match_invitation_response();

-- Tell applicants when the team approves or rejects their seller application.
create or replace function app_private.notify_seller_application_decision()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_title text;
  v_body text;
  v_target text;
begin
  if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
    return new;
  end if;

  if new.status = 'approved' then
    v_title := 'Ta candidature vendeur est acceptée';
    v_body := 'Bonne nouvelle ! Ton compte Moshi est maintenant activé en tant que vendeur.';
    v_target := '/seller';
  else
    v_title := 'Mise à jour de ta candidature vendeur';
    v_body := 'Après examen, ton inscription vendeur n’a pas été acceptée.';
    v_target := '/settings';
  end if;

  if nullif(trim(new.admin_note), '') is not null then
    v_body := v_body || ' Message de l’équipe : ' || left(trim(new.admin_note), 700);
  end if;

  insert into public.notifications (
    user_id, actor_id, type, title, body, data, target_url
  ) values (
    new.user_id,
    new.reviewed_by,
    'seller_application',
    v_title,
    left(v_body, 500),
    jsonb_build_object(
      'seller_request_id', new.id,
      'status', new.status,
      'admin_note', new.admin_note
    ),
    v_target
  );

  return new;
end;
$function$;

drop trigger if exists seller_application_decision_notification on public.seller_conversion_requests;
create trigger seller_application_decision_notification
after update of status on public.seller_conversion_requests
for each row
when (old.status = 'pending' and new.status in ('approved', 'rejected'))
execute function app_private.notify_seller_application_decision();

-- Notify users when support replies or changes the status of their ticket.
create or replace function app_private.notify_support_ticket_updated()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_title text;
  v_body text;
begin
  if old.admin_response is not distinct from new.admin_response
     and old.status is not distinct from new.status then
    return new;
  end if;

  if new.admin_response is distinct from old.admin_response
     and nullif(trim(new.admin_response), '') is not null then
    v_title := 'L’équipe Moshi a répondu à ton signalement';
    v_body := left(trim(new.admin_response), 450);
  else
    v_title := 'Mise à jour de ton signalement';
    v_body := case new.status
      when 'in_progress' then 'Ton signalement est en cours de traitement.'
      when 'resolved' then 'Ton signalement a été marqué comme résolu.'
      when 'closed' then 'Ton signalement a été clôturé.'
      else 'Le statut de ton signalement a été mis à jour.'
    end;
  end if;

  insert into public.notifications (
    user_id, actor_id, type, title, body, data, target_url
  ) values (
    new.user_id,
    auth.uid(),
    'system',
    v_title,
    v_body,
    jsonb_build_object(
      'support_ticket_id', new.id,
      'category', new.category,
      'status', new.status
    ),
    '/support/report-problem'
  );

  return new;
end;
$function$;

drop trigger if exists support_ticket_update_notification on public.support_tickets;
create trigger support_ticket_update_notification
after update of admin_response, status on public.support_tickets
for each row
execute function app_private.notify_support_ticket_updated();

-- Notify users when a Coins top-up is refused or expires (success is already handled by the payment webhook).
create or replace function app_private.notify_coin_topup_failed()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
begin
  if old.status <> 'pending' or new.status not in ('failed', 'expired') then
    return new;
  end if;

  insert into public.notifications (
    user_id, type, title, body, data, target_url
  ) values (
    new.user_id,
    'coin_topup',
    case new.status
      when 'expired' then 'Recharge de coins expirée'
      else 'Recharge de coins non aboutie'
    end,
    case new.status
      when 'expired' then 'Le délai de paiement de ta recharge est expiré. Tu peux recommencer depuis ton portefeuille.'
      else 'Le paiement de ta recharge n’a pas été confirmé. Aucun coin n’a été ajouté à ton portefeuille.'
    end,
    jsonb_build_object(
      'topup_id', new.id,
      'status', new.status,
      'amount_xof', new.amount_xof
    ),
    '/wallet/coins'
  );

  return new;
end;
$function$;

drop trigger if exists coin_topups_notify_failure on public.coin_topups;
create trigger coin_topups_notify_failure
after update of status on public.coin_topups
for each row
when (old.status = 'pending' and new.status in ('failed', 'expired'))
execute function app_private.notify_coin_topup_failed();

-- Backfill missing notifications for existing records only; avoid duplicates.
insert into public.notifications (user_id, actor_id, type, title, body, data, target_url)
select
  li.invitee_id,
  li.inviter_id,
  'live_match_invitation',
  'Défi Moshi',
  'Tu as reçu une invitation à un match live.',
  jsonb_build_object('invitation_id', li.id, 'live_id', li.live_id),
  '/live/match/invitations'
from public.live_invitations li
where li.invitation_type = 'match'
  and li.status = 'pending'
  and not exists (
    select 1 from public.notifications n
    where n.user_id = li.invitee_id
      and n.type = 'live_match_invitation'
      and n.data ->> 'invitation_id' = li.id::text
  );

insert into public.notifications (user_id, actor_id, type, title, body, data, target_url)
select
  r.user_id,
  r.reviewed_by,
  'seller_application',
  case when r.status = 'approved' then 'Ta candidature vendeur est acceptée' else 'Mise à jour de ta candidature vendeur' end,
  case when r.status = 'approved'
    then 'Bonne nouvelle ! Ton compte Moshi est maintenant activé en tant que vendeur.'
    else 'Après examen, ton inscription vendeur n’a pas été acceptée.'
  end || case when nullif(trim(r.admin_note), '') is not null then ' Message de l’équipe : ' || left(trim(r.admin_note), 700) else '' end,
  jsonb_build_object('seller_request_id', r.id, 'status', r.status, 'admin_note', r.admin_note),
  case when r.status = 'approved' then '/seller' else '/settings' end
from public.seller_conversion_requests r
where r.status in ('approved', 'rejected')
  and not exists (
    select 1 from public.notifications n
    where n.user_id = r.user_id
      and n.type = 'seller_application'
      and n.data ->> 'seller_request_id' = r.id::text
  );

insert into public.notifications (user_id, actor_id, type, title, body, data, target_url)
select
  t.user_id,
  null,
  'system',
  case when nullif(trim(t.admin_response), '') is not null
    then 'L’équipe Moshi a répondu à ton signalement'
    else 'Mise à jour de ton signalement'
  end,
  case when nullif(trim(t.admin_response), '') is not null
    then left(trim(t.admin_response), 450)
    else case t.status
      when 'in_progress' then 'Ton signalement est en cours de traitement.'
      when 'resolved' then 'Ton signalement a été marqué comme résolu.'
      when 'closed' then 'Ton signalement a été clôturé.'
      else 'Le statut de ton signalement a été mis à jour.'
    end
  end,
  jsonb_build_object('support_ticket_id', t.id, 'category', t.category, 'status', t.status),
  '/support/report-problem'
from public.support_tickets t
where (nullif(trim(t.admin_response), '') is not null or t.status <> 'open')
  and not exists (
    select 1 from public.notifications n
    where n.user_id = t.user_id
      and n.type = 'system'
      and n.data ->> 'support_ticket_id' = t.id::text
  );

insert into public.notifications (user_id, type, title, body, data, target_url)
select
  c.user_id,
  'coin_topup',
  case c.status when 'expired' then 'Recharge de coins expirée' else 'Recharge de coins non aboutie' end,
  case c.status
    when 'expired' then 'Le délai de paiement de ta recharge est expiré. Tu peux recommencer depuis ton portefeuille.'
    else 'Le paiement de ta recharge n’a pas été confirmé. Aucun coin n’a été ajouté à ton portefeuille.'
  end,
  jsonb_build_object('topup_id', c.id, 'status', c.status, 'amount_xof', c.amount_xof),
  '/wallet/coins'
from public.coin_topups c
where c.status in ('failed', 'expired')
  and not exists (
    select 1 from public.notifications n
    where n.user_id = c.user_id
      and n.type = 'coin_topup'
      and n.data ->> 'topup_id' = c.id::text
  );
