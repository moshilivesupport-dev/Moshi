-- ROLLBACK Moshi Live lot 2.
-- ATTENTION : DROP TABLE supprime les votes et questions enregistrés.
-- Le bucket live-covers est conservé afin de ne pas supprimer d'éventuels fichiers.
drop trigger if exists live_messages_enforce_rules on public.live_messages;
drop function if exists public.enforce_live_message_rules();
drop policy if exists "live_covers_read" on storage.objects;
drop policy if exists "live_covers_insert" on storage.objects;
drop policy if exists "live_poll_votes_select" on public.live_poll_votes;
drop policy if exists "live_poll_votes_insert" on public.live_poll_votes;
drop policy if exists "live_questions_select" on public.live_questions;
drop policy if exists "live_questions_insert" on public.live_questions;
drop policy if exists "live_questions_update_host" on public.live_questions;
drop table if exists public.live_poll_votes;
drop table if exists public.live_questions;
alter table public.lives drop column if exists settings;
