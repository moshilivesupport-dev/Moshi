drop policy if exists seller_suspensions_admin_read on public.seller_moderation_suspensions;
create policy seller_suspensions_admin_read
on public.seller_moderation_suspensions
for select
to authenticated
using (
  exists (
    select 1 from public.admin_users au
    where au.user_id = (select auth.uid())
  )
);
grant select on public.seller_moderation_suspensions to authenticated;
