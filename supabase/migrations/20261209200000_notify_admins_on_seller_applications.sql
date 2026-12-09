
alter table public.notifications
  drop constraint if exists notifications_type_allowed_check;

alter table public.notifications
  add constraint notifications_type_allowed_check
  check (type = any (array[
    'like','comment','follow','message','order','gift','live','system',
    'story_like','video_repost','scheduled_live','video_promotion',
    'coin_topup','coin_topup_refund','live_match_invitation','seller_application'
  ]));

create or replace function app_private.notify_seller_conversion_request_created()
returns trigger
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $$
begin
  if new.status <> 'pending' then
    return new;
  end if;

  insert into public.notifications (
    user_id, actor_id, type, title, body, data, target_url
  )
  select
    admins.user_id,
    new.user_id,
    'seller_application',
    'Nouvelle demande vendeur',
    case
      when nullif(trim(new.shop_name), '') is not null
        then 'Une candidature pour la boutique « ' || left(trim(new.shop_name), 100) || ' » attend ton examen.'
      else 'Une nouvelle candidature vendeur attend ton examen.'
    end,
    jsonb_build_object(
      'seller_request_id', new.id,
      'applicant_id', new.user_id,
      'shop_name', new.shop_name,
      'status', new.status
    ),
    '/admin/seller-requests'
  from public.admin_users admins
  where admins.user_id <> new.user_id;

  return new;
end;
$$;

drop trigger if exists seller_conversion_requests_notify_admins
  on public.seller_conversion_requests;

create trigger seller_conversion_requests_notify_admins
after insert on public.seller_conversion_requests
for each row
when (new.status = 'pending')
execute function app_private.notify_seller_conversion_request_created();

-- Notify administrators about pending applications that existed before this trigger.
insert into public.notifications (
  user_id, actor_id, type, title, body, data, target_url
)
select
  admins.user_id,
  requests.user_id,
  'seller_application',
  'Nouvelle demande vendeur',
  case
    when nullif(trim(requests.shop_name), '') is not null
      then 'Une candidature pour la boutique « ' || left(trim(requests.shop_name), 100) || ' » attend ton examen.'
    else 'Une nouvelle candidature vendeur attend ton examen.'
  end,
  jsonb_build_object(
    'seller_request_id', requests.id,
    'applicant_id', requests.user_id,
    'shop_name', requests.shop_name,
    'status', requests.status
  ),
  '/admin/seller-requests'
from public.admin_users admins
cross join public.seller_conversion_requests requests
where requests.status = 'pending'
  and admins.user_id <> requests.user_id
  and not exists (
    select 1
    from public.notifications n
    where n.user_id = admins.user_id
      and n.type = 'seller_application'
      and n.data ->> 'seller_request_id' = requests.id::text
  );
