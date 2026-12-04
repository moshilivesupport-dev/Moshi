alter table public.viral_ai_audits add column if not exists input_hash text;
create index if not exists viral_ai_audits_cache_lookup_idx
  on public.viral_ai_audits(user_id, audit_type, input_hash, created_at desc)
  where status = 'completed' and input_hash is not null;
