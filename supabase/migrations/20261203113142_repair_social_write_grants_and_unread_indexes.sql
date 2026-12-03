-- Repair missing UPDATE grants for recipient-scoped notification/message read state.
-- RLS remains the authorization boundary; this migration only restores the SQL
-- privileges required for the existing owner/recipient policies to run.

begin;

grant update on table public.notifications to authenticated;
grant update on table public.messages to authenticated;

drop index if exists public.notifications_user_unread_created_idx;
create index notifications_user_unread_created_idx
  on public.notifications (user_id, read_at, created_at desc)
  where read_at is null;

create index if not exists messages_receiver_unread_idx
  on public.messages (receiver_id, created_at desc)
  where receiver_id is not null and read = false;

revoke all on function public.create_conversation(uuid[]) from public, anon;
grant execute on function public.create_conversation(uuid[]) to authenticated;

commit;
