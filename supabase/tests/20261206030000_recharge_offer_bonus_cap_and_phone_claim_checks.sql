-- Vérifications statiques de la migration Partie 3.
-- À exécuter après la migration dans SQL Editor. Aucun paiement n'est lancé.
do $$
declare
  v_offer public.recharge_offers%rowtype;
begin
  select * into v_offer from public.recharge_offers where id = true;
  if not found then raise exception 'Configuration recharge_offers absente.'; end if;
  if v_offer.bonus_percent <> 10 then raise exception 'Le bonus doit être configuré à 10%%.'; end if;
  if v_offer.bonus_max_coins <> 10000 then raise exception 'Le plafond par défaut doit être 10 000 coins.'; end if;
  if v_offer.duration_days <> 7 then raise exception 'La durée de l’offre doit être de 7 jours.'; end if;
  if least(floor(1000 * v_offer.bonus_percent / 100)::bigint, v_offer.bonus_max_coins) <> 100 then raise exception 'Le bonus de 1 000 coins doit être de 100 coins.'; end if;
  if least(floor(500000 * v_offer.bonus_percent / 100)::bigint, v_offer.bonus_max_coins) <> 10000 then raise exception 'Le bonus de 500 000 coins doit être plafonné à 10 000.'; end if;
  if v_offer.offer_starts_at is null then raise exception 'La date de lancement de l’offre doit être définie.'; end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='coin_topups' and column_name='payer_phone_hash'
  ) then raise exception 'coin_topups.payer_phone_hash manquant.'; end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='recharge_offer_phone_claims' and c.relrowsecurity
  ) then raise exception 'RLS doit être activé sur recharge_offer_phone_claims.'; end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='recharge_offer_phone_claims' and indexdef ilike '%UNIQUE%'
  ) then raise exception 'La contrainte unique du numéro Mobile Money est absente.'; end if;
  if has_function_privilege('anon','public.confirm_coin_topup(text,text,bigint)','EXECUTE')
     or has_function_privilege('authenticated','public.confirm_coin_topup(text,text,bigint)','EXECUTE') then
    raise exception 'La fonction de confirmation ne doit pas être exécutable par les clients.';
  end if;
end $$;

select
  bonus_percent,
  bonus_max_coins,
  duration_days,
  gift_count,
  gift_release_hours,
  gift_validity_days,
  offer_starts_at
from public.recharge_offers
where id = true;
