-- Keep administrator accounts verified as a database invariant.
-- Admin membership grants the verification badge without a paid subscription.
create or replace function public.keep_admin_profiles_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.admin_users au where au.user_id = new.id
  ) then
    new.is_verified := true;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_keep_admin_verified on public.profiles;
create trigger profiles_keep_admin_verified
before insert or update on public.profiles
for each row execute function public.keep_admin_profiles_verified();

create or replace function public.sync_admin_membership_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set is_verified = true, updated_at = now()
   where id = new.user_id;
  return new;
end;
$$;

drop trigger if exists admin_membership_auto_verify_profile on public.admin_users;
create trigger admin_membership_auto_verify_profile
after insert or update of user_id on public.admin_users
for each row execute function public.sync_admin_membership_verified();

update public.profiles p
set is_verified = true, updated_at = now()
where exists (
  select 1 from public.admin_users au where au.user_id = p.id
);
