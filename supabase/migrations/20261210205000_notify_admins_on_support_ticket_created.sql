-- Notify every registered Moshi administrator when a new support ticket arrives.
-- The trigger uses the existing "system" notification type and points to the inbox.

create or replace function app_private.notify_admins_on_support_ticket_created()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
begin
  insert into public.notifications (
    user_id, actor_id, type, title, body, data, target_url
  )
  select
    admins.user_id,
    new.user_id,
    'system',
    'Nouveau signalement reçu',
    left(coalesce(nullif(trim(new.subject), ''), 'Un utilisateur a envoyé un problème à l’équipe Moshi.'), 180),
    jsonb_build_object(
      'support_ticket_id', new.id,
      'category', new.category,
      'status', new.status,
      'subject', new.subject
    ),
    '/admin/disputes'
  from public.admin_users admins
  where admins.user_id <> new.user_id;

  return new;
end;
$$;

drop trigger if exists support_tickets_notify_admins on public.support_tickets;
create trigger support_tickets_notify_admins
after insert on public.support_tickets
for each row
execute function app_private.notify_admins_on_support_ticket_created();
