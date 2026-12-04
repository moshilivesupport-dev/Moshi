-- Restore hashtag discovery, structured video message references and admin verification.
create table if not exists public.hashtags (
  id uuid primary key default gen_random_uuid(),
  tag text not null unique,
  usage_count bigint not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint hashtags_tag_format check (tag = lower(tag) and tag ~ '^[[:alnum:]_]{1,64}$')
);

create table if not exists public.video_hashtags (
  video_id uuid not null references public.videos(id) on delete cascade,
  hashtag_id uuid not null references public.hashtags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, hashtag_id)
);

create index if not exists video_hashtags_hashtag_idx on public.video_hashtags(hashtag_id, video_id);
create index if not exists hashtags_usage_idx on public.hashtags(usage_count desc, last_used_at desc);

alter table public.hashtags enable row level security;
alter table public.video_hashtags enable row level security;

drop policy if exists hashtags_public_read on public.hashtags;
create policy hashtags_public_read on public.hashtags for select to anon, authenticated using (true);

drop policy if exists video_hashtags_public_read on public.video_hashtags;
create policy video_hashtags_public_read on public.video_hashtags for select to anon, authenticated using (true);

grant select on public.hashtags, public.video_hashtags to anon, authenticated;

create or replace function public.sync_video_hashtags()
returns trigger language plpgsql security definer set search_path = public
as $$
declare matched_tag text;
begin
  delete from public.video_hashtags where video_id = new.id;

  if new.status = 'published' and coalesce(new.is_public,true) = true and new.product_id is null then
    for matched_tag in
      select distinct lower(m[1])
      from regexp_matches(coalesce(new.caption, ''), '#([[:alnum:]_]{1,64})', 'g') as m
    loop
      insert into public.hashtags(tag, usage_count, last_used_at)
      values (matched_tag, 0, now())
      on conflict (tag) do update set last_used_at = excluded.last_used_at;

      insert into public.video_hashtags(video_id, hashtag_id)
      select new.id, h.id from public.hashtags h where h.tag = matched_tag
      on conflict do nothing;
    end loop;
  end if;

  update public.hashtags h
     set usage_count = counts.n,
         last_used_at = counts.last_used
    from (
      select h2.id, count(vh.video_id)::bigint as n, max(v.created_at) as last_used
      from public.hashtags h2
      left join public.video_hashtags vh on vh.hashtag_id = h2.id
      left join public.videos v on v.id = vh.video_id
      group by h2.id
    ) counts
   where h.id = counts.id;

  return new;
end;
$$;

drop trigger if exists videos_sync_hashtags on public.videos;
create trigger videos_sync_hashtags
after insert or update of caption, status, is_public, product_id on public.videos
for each row execute function public.sync_video_hashtags();

update public.videos set caption = caption
where status = 'published' and coalesce(is_public,true) = true and product_id is null;

create or replace function public.search_hashtags(p_query text, p_limit integer default 50)
returns table (
  id uuid,
  tag text,
  usage_count bigint,
  recent_video_count bigint,
  last_used_at timestamptz
)
language sql stable security invoker set search_path = public
as $$
  select h.id, h.tag, h.usage_count,
         count(vh.video_id) filter (where v.created_at >= now() - interval '7 days')::bigint as recent_video_count,
         h.last_used_at
  from public.hashtags h
  left join public.video_hashtags vh on vh.hashtag_id = h.id
  left join public.videos v on v.id = vh.video_id
  where h.tag ilike '%' || trim(both '#' from lower(coalesce(p_query,''))) || '%'
  group by h.id,h.tag,h.usage_count,h.last_used_at
  order by recent_video_count desc, h.usage_count desc, h.tag asc
  limit greatest(1, least(coalesce(p_limit,50),100));
$$;
grant execute on function public.search_hashtags(text,integer) to anon, authenticated;

drop view if exists public.trending_hashtags;
create view public.trending_hashtags as
select h.id, h.tag, h.usage_count,
       count(vh.video_id) filter (where v.created_at >= now() - interval '7 days')::bigint as recent_video_count,
       h.last_used_at
from public.hashtags h
left join public.video_hashtags vh on vh.hashtag_id=h.id
left join public.videos v on v.id=vh.video_id
group by h.id,h.tag,h.usage_count,h.last_used_at;
grant select on public.trending_hashtags to anon, authenticated;

alter table public.messages add column if not exists video_id uuid references public.videos(id) on delete set null;
create index if not exists messages_video_id_idx on public.messages(video_id) where video_id is not null;

create or replace function public.enforce_active_verification_subscription()
returns trigger language plpgsql security definer set search_path = public
as $function$
begin
  if new.is_verified is true
     and (tg_op = 'INSERT' or old.is_verified is distinct from true)
     and not exists (select 1 from public.admin_users au where au.user_id = new.id)
     and not exists (
       select 1 from public.verification_subscriptions s
       where s.user_id = new.id and s.status = 'active'
         and s.current_period_end is not null and s.current_period_end > now()
     )
  then
    raise exception 'Un abonnement de certification actif est requis.'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

update public.profiles p
set is_verified = true, updated_at = now()
where p.username = 'moshi' and p.role = 'admin'
  and exists (select 1 from public.admin_users au where au.user_id = p.id);
