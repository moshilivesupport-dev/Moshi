-- Allow all notification types already emitted by Moshi triggers.
alter table public.notifications
  drop constraint if exists notifications_type_allowed_check;

alter table public.notifications
  add constraint notifications_type_allowed_check
  check (type = any (array[
    'like'::text,
    'comment'::text,
    'follow'::text,
    'message'::text,
    'order'::text,
    'gift'::text,
    'live'::text,
    'system'::text,
    'story_like'::text,
    'video_repost'::text,
    'scheduled_live'::text
  ]));
