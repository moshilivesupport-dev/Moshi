# Partie 3 — migrations de recharge et procédure de remboursement

## Ordre obligatoire des migrations

À appliquer manuellement dans Supabase SQL Editor, dans cet ordre :

1. `20261206030000_recharge_offer_bonus_cap_and_phone_claim.sql`
2. `20261206031000_wallet_coin_balance_split.sql`
3. `20261206032000_schedule_bonus_coin_expiration.sql`
4. `20261206033000_record_coin_topup_refunds_and_recover_coins.sql`

Chaque migration a son fichier correspondant dans `supabase/rollbacks/` et son contrôle dans `supabase/tests/`.

Ne lance pas les rollbacks en cas de transactions remboursées ou de dettes de coins non soldées : le rollback de la migration 330 bloque volontairement dans ces situations.

## Expiration des coins bonus

La migration 320 crée les lots de coins achetés, suit séparément les coins bonus expirés et planifie `expire_wallet_bonus_coins()` toutes les 15 minutes avec pg_cron. Les coins achetés ne sont pas expirés.

## Remboursement Mobile Money

CinetPay ne fournit pas, dans l'API du SDK JavaScript actuellement utilisé par Moshi, de méthode de remboursement de paiement documentée. Le SDK expose les transferts d'argent et la vérification de leur statut. La restitution monétaire doit donc être effectuée et confirmée séparément dans le compte marchand / le processus de remboursement convenu avec CinetPay.

Une fois le remboursement monétaire réellement confirmé, un administrateur Moshi authentifié peut enregistrer la référence externe via :

`POST /api/admin/coins/topups/refund`

Corps JSON :

```json
{
  "merchantTransactionId": "REFERENCE_MOSHI",
  "refundReference": "REFERENCE_RETOUR_CINETPAY",
  "refundedAmountXof": 750,
  "externallyConfirmed": true
}
```

La route ne transfère pas d'argent. Elle vérifie le rôle administrateur, appelle la fonction SQL protégée, retire les coins encore présents, supprime les cadeaux non envoyés issus de la recharge et crée une dette interne pour les coins déjà dépensés. Les prochaines recharges remboursent cette dette avant d'augmenter le solde disponible. L'opération est idempotente par recharge.

Les recharges confirmées avant l'installation du suivi des lots (migration 320) ne peuvent pas être remboursées automatiquement par cette fonction : elles nécessitent une réconciliation manuelle.

## Contrôles

- `supabase/tests/20261206030000_recharge_offer_bonus_cap_and_phone_claim_checks.sql`
- `supabase/tests/20261206031000_wallet_coin_balance_split_checks.sql`
- `supabase/tests/20261206032000_schedule_bonus_coin_expiration_checks.sql`
- `supabase/tests/20261206033000_record_coin_topup_refunds_and_recover_coins_checks.sql`

Ces fichiers sont des contrôles SQL à lancer après les migrations. Ils ne doivent pas être interprétés comme des tests de paiement CinetPay en sandbox.
