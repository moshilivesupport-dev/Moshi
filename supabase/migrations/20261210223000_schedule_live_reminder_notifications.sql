-- Deliver the promised 15-minute reminder for scheduled lives.
alter table public.scheduled_lives
  add column if not exists reminder_sent_at timestamptz;

create index if not exists scheduled_lives_pending_reminder_idx
  on public.scheduled_lives(status, scheduled_at)
  where reminder_sent_at is null;

create or replace function app_private.send_scheduled_live_reminders()
returns integer
language plpgsql
security definer
set search_path = public, app_private, pg_temp
as $function$
declare
  v_live record;
  v_creator_name text;
  v_sent integer := 0;
begin
  for v_live in
    select s.id, s.user_id, s.title, s.scheduled_at
    from public.scheduled_lives s
    where s.status = 'scheduled'
      and s.reminder_sent_at is null
      and s.scheduled_at > now()
      and s.scheduled_at <= now() + interval '15 minutes'
    order by s.scheduled_at asc
    for update skip locked
  loop
    select coalesce(nullif(p.username, ''), nullif(p.full_name, ''), 'Un créateur')
      into v_creator_name
    from public.profiles p
    where p.id = v_live.user_id;

    insert into public.notifications (
      user_id, actor_id, type, title, body, data, target_url
    )
    select
      f.follower_id,
      v_live.user_id,
      'scheduled_live',
      'Ton rappel de live',
      coalesce(v_creator_name, 'Un créateur') || ' commence son live dans environ 15 minutes : ' || v_live.title,
      jsonb_build_object(
        'scheduled_live_id', v_live.id,
        'scheduled_at', v_live.scheduled_at,
        'reminder', true
      ),
      '/live/schedule'
    from public.follows f
    where f.following_id = v_live.user_id
      and f.follower_id <> v_live.user_id;

    update public.scheduled_lives
    set reminder_sent_at = now()
    where id = v_live.id
      and reminder_sent_at is null;

    v_sent := v_sent + 1;
  end loop;

  return v_sent;
end;
$function$;

-- Keep one active minute-level job; it processes only scheduled lives inside the 15-minute window.
select cron.unschedule(jobid)
from cron.job
where jobname = 'moshi-scheduled-live-reminders';

select cron.schedule(
  'moshi-scheduled-live-reminders',
  '* * * * *',
  'select app_private.send_scheduled_live_reminders();'
);
