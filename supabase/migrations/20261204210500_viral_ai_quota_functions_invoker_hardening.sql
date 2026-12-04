create or replace function public.reserve_viral_ai_quota(p_user_id uuid, p_audit_type text)
returns boolean language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_month date := date_trunc('month', now())::date;
  v_video_count integer;
  v_account_count integer;
begin
  if current_user <> 'service_role' then raise exception 'Not allowed'; end if;
  if p_audit_type not in ('video','account') then raise exception 'Invalid audit type'; end if;
  insert into public.viral_ai_usage(user_id, month_start) values (p_user_id, v_month)
    on conflict (user_id, month_start) do nothing;
  select video_audits, account_audits into v_video_count, v_account_count
    from public.viral_ai_usage where user_id = p_user_id and month_start = v_month for update;
  if p_audit_type = 'video' then
    if v_video_count >= 30 then return false; end if;
    update public.viral_ai_usage set video_audits = video_audits + 1, updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  else
    if v_account_count >= 2 then return false; end if;
    update public.viral_ai_usage set account_audits = account_audits + 1, updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  end if;
  return true;
end; $$;

create or replace function public.release_viral_ai_quota(p_user_id uuid, p_audit_type text)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_month date := date_trunc('month', now())::date;
begin
  if current_user <> 'service_role' then raise exception 'Not allowed'; end if;
  if p_audit_type = 'video' then
    update public.viral_ai_usage set video_audits = greatest(0, video_audits - 1), updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  elsif p_audit_type = 'account' then
    update public.viral_ai_usage set account_audits = greatest(0, account_audits - 1), updated_at = now()
      where user_id = p_user_id and month_start = v_month;
  end if;
end; $$;

revoke all on function public.reserve_viral_ai_quota(uuid,text) from public, anon, authenticated;
revoke all on function public.release_viral_ai_quota(uuid,text) from public, anon, authenticated;
grant execute on function public.reserve_viral_ai_quota(uuid,text) to service_role;
grant execute on function public.release_viral_ai_quota(uuid,text) to service_role;
