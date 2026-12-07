-- Prevent direct RPC invocation of the trigger-only enforcement function.
-- The trigger on public.live_messages continues to invoke this function.
revoke execute on function public.enforce_live_message_rules() from public, anon, authenticated;
