-- All product writes must go through the server routes and service-role RPC.
-- Remove client-side table write policies so a seller cannot bypass requireRole.
drop policy if exists products_owner_insert on public.products;
drop policy if exists products_owner_update on public.products;
drop policy if exists products_owner_delete on public.products;

-- Retire the legacy client-callable product RPC.
revoke all on function public.create_seller_product(text,text,numeric,integer,text,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.create_seller_product(text,text,numeric,integer,text,text,text,jsonb)
  to service_role;
