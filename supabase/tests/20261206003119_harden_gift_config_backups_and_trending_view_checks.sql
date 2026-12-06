-- Verify security hardening for gift configuration and rollback snapshots.
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.coin_packs_part1_backup'::regclass) then
    raise exception 'coin_packs_part1_backup must have RLS enabled.';
  end if;
  if not (select relrowsecurity from pg_class where oid='public.gift_tier_fields_part1_backup'::regclass) then
    raise exception 'gift_tier_fields_part1_backup must have RLS enabled.';
  end if;
  if has_table_privilege('anon','public.coin_packs_part1_backup','select')
     or has_table_privilege('authenticated','public.coin_packs_part1_backup','select')
     or has_table_privilege('anon','public.gift_tier_fields_part1_backup','select')
     or has_table_privilege('authenticated','public.gift_tier_fields_part1_backup','select') then
    raise exception 'Client roles must not read rollback snapshots.';
  end if;
  if not exists (
    select 1 from pg_class
    where oid='public.trending_hashtags'::regclass
      and reloptions @> array['security_invoker=true']
  ) then
    raise exception 'trending_hashtags must use security_invoker.';
  end if;
end $$;
