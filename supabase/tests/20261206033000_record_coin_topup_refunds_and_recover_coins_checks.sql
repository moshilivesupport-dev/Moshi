-- Vérifications statiques du mécanisme de remboursement et de récupération de dette.
do $$
begin
  if to_regclass('public.coin_topup_refunds') is null then raise exception 'Table des remboursements absente.'; end if;
  if not exists (select 1 from pg_constraint where conrelid='public.coin_packs'::regclass and conname='coin_packs_price_fcfa_integer_check') then raise exception 'Les prix des packs doivent être des entiers.'; end if;
  if not exists (select 1 from pg_constraint where conrelid='public.gifts'::regclass and conname='gifts_price_integer_check') then raise exception 'Les prix des cadeaux doivent être des entiers.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='wallets' and column_name='coin_debt_balance') then raise exception 'Colonne de dette de coins absente.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='coin_topups' and column_name='refund_reference') then raise exception 'Référence de remboursement absente.'; end if;
  if not exists (select 1 from pg_proc where oid='public.reverse_coin_topup(text,text,bigint)'::regprocedure) then raise exception 'Fonction de reprise des coins absente.'; end if;
  if has_function_privilege('anon','public.reverse_coin_topup(text,text,bigint)','EXECUTE')
     or has_function_privilege('authenticated','public.reverse_coin_topup(text,text,bigint)','EXECUTE') then
    raise exception 'La fonction de remboursement ne doit pas être accessible aux clients.';
  end if;
  if pg_get_functiondef('public.confirm_coin_topup(text,text,bigint)'::regprocedure) not ilike '%wallet_coin_purchase_lots%'
     or pg_get_functiondef('public.confirm_coin_topup(text,text,bigint)'::regprocedure) not ilike '%coin_debt_balance%' then
    raise exception 'La confirmation de paiement ne crée pas les lots ou ne récupère pas les dettes.';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.coin_topups'::regclass
      and pg_get_constraintdef(oid) ilike '%refunded%'
  ) then raise exception 'Le statut refunded n’est pas autorisé.'; end if;
end $$;
