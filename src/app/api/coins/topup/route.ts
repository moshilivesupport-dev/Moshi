import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createCinetPayClient,
  getMoshiPublicUrl,
  hashNotifyToken,
  normalizeTogoPhone,
} from "@/lib/payments/cinetpay";

export const dynamic = "force-dynamic";

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}

function splitName(value: string | null | undefined) {
  const parts = String(value || "Client Moshi").trim().split(/\s+/).filter(Boolean);
  return {
    firstName: ((parts[0] || "Client").length < 2 ? "Client" : parts[0]).slice(0, 255),
    lastName: ((parts.slice(1).join(" ") || "Moshi").length < 2 ? "Moshi" : parts.slice(1).join(" ")).slice(0, 255),
  };
}

async function logAttempt(admin: ReturnType<typeof createAdminClient>, userId: string, action: string, topupId?: string, metadata: Record<string, unknown> = {}) {
  await admin.from("coin_topup_attempts").insert({
    user_id: userId, topup_id: topupId || null, action,
    metadata,
  });
}

export async function POST(request: Request) {
  let reference: string | null = null;
  let topupId: string | null = null;
  let userId: string | null = null;
  let admin: ReturnType<typeof createAdminClient> | null = null;

  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return errorResponse("Connecte-toi pour recharger tes coins.", 401);
    userId = user.id;
    admin = createAdminClient();
    if (!user.email) return errorResponse("Une adresse e-mail est nécessaire pour le paiement.", 400);

    const body = await request.json().catch(() => null) as { packId?: string; customCoins?: number; phone?: string; operator?: string } | null;
    const packId = String(body?.packId || "");
    const customCoinsInput = body?.customCoins;
    const isCustom = customCoinsInput !== undefined && customCoinsInput !== null;
    if (isCustom && packId) return errorResponse("Choisis un pack ou un montant personnalisé, pas les deux.");
    const operator = String(body?.operator || "") as "MOOV_TG" | "TMONEY_TG";
    const phone = normalizeTogoPhone(String(body?.phone || ""));
    if (!isCustom && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(packId)) {
      return errorResponse("Pack de coins invalide.");
    }
    if (isCustom && !Number.isSafeInteger(customCoinsInput)) {
      return errorResponse("Le nombre de coins doit être un entier valide.");
    }
    if (!phone) return errorResponse("Saisis un numéro Mobile Money togolais valide avec ses 8 chiffres ou +228.");
    if (!["MOOV_TG", "TMONEY_TG"].includes(operator)) return errorResponse("Choisis Moov Money ou TMoney.");

    const [{ data: pack }, { data: profile }, { data: offer }, { data: priorPaid }, { data: economy }, { data: operatorLimit }] = await Promise.all([
      isCustom ? Promise.resolve({ data: null }) : admin.from("coin_packs").select("id,name,coins,price_fcfa,bonus,is_active").eq("id", packId).eq("is_active", true).maybeSingle(),
      admin.from("profiles").select("full_name,username,preferred_language,created_at").eq("id", user.id).maybeSingle(),
      admin.from("recharge_offers").select("is_active,bonus_percent,bonus_max_coins,duration_days,offer_starts_at,max_per_transaction_xof,max_per_day_xof").eq("id", true).maybeSingle(),
      admin.from("coin_topups").select("id").eq("user_id", user.id).eq("status", "paid").limit(1),
      admin.from("coin_economy_config").select("coin_value_numerator,coin_value_denominator,min_purchase_fcfa,min_purchase_coins,large_purchase_confirmation_coins").eq("id", true).single(),
      admin.from("payment_limits").select("max_transaction_fcfa,max_daily_fcfa").eq("operator", operator).eq("is_active", true).maybeSingle(),
    ]);
    if (!economy) return errorResponse("La configuration des coins est indisponible. Réessaie après la mise à jour du système.", 503);
    if (!isCustom && !pack) return errorResponse("Ce pack de coins n'est plus disponible.", 404);
    await admin.from("profiles").update({ phone }).eq("id", user.id);

    const coins = isCustom ? Number(customCoinsInput) : Number(pack!.coins);
    const { data: calculatedPrice, error: priceError } = await admin.rpc("moshi_coin_price_fcfa", { p_coins: coins });
    if (priceError) throw priceError;
    const amountXof = Number(calculatedPrice);
    const storedPackPrice = isCustom ? amountXof : Number(pack!.price_fcfa);
    const bonus = isCustom ? 0 : Number(pack!.bonus || 0);
    const minimumCoins = Number(economy.min_purchase_coins);
    const minimumFcfa = Number(economy.min_purchase_fcfa);
    if (coins < minimumCoins || amountXof < minimumFcfa) {
      await logAttempt(admin, user.id, "below_minimum", undefined, { coins, amount_xof: amountXof });
      return errorResponse(`Le minimum d'achat est de ${minimumCoins.toLocaleString("fr-FR")} coins (${minimumFcfa.toLocaleString("fr-FR")} FCFA)`);
    }
    if (!operatorLimit) return errorResponse("Les limites de paiement de cet opérateur ne sont pas configurées.", 503);
    const maxTransaction = Number(operatorLimit.max_transaction_fcfa);
    const maxDaily = Number(operatorLimit.max_daily_fcfa);
    if (!Number.isSafeInteger(amountXof) || !Number.isSafeInteger(coins) || !Number.isSafeInteger(bonus) || bonus < 0 || amountXof !== storedPackPrice) {
      return errorResponse("Ce pack possède un montant ou un nombre de coins invalide.", 409);
    }
    if (amountXof > maxTransaction) {
      await logAttempt(admin, user.id, "transaction_limit_exceeded", undefined, { amount_xof: amountXof, max_transaction_fcfa: maxTransaction, operator });
      return errorResponse("Le montant dépasse la limite par transaction. Effectue plusieurs recharges.", 400);
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: recent, error: recentError } = await admin.from("coin_topups")
      .select("amount_xof").eq("user_id", user.id).gte("created_at", since)
      .in("status", ["pending", "paid", "failed", "expired", "cancelled"]);
    if (recentError) throw recentError;
    const dailyTotal = (recent || []).reduce((sum, row) => sum + Number(row.amount_xof || 0), 0);
    if ((recent || []).length >= 10 || dailyTotal + amountXof > maxDaily) {
      await logAttempt(admin, user.id, "rate_limited", undefined, { amount_xof: amountXof });
      return errorResponse("La limite de recharge sur 24 heures est atteinte. Réessaie plus tard.", 429);
    }

    const { data: pending } = await admin.from("coin_topups")
      .select("id,pack_id,coins,merchant_transaction_id,payment_url,created_at")
      .eq("user_id", user.id).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();

    if (pending) {
      const age = Date.now() - new Date(pending.created_at).getTime();
      if (age < 20 * 60 * 1000) {
        if (pending.pack_id !== (isCustom ? null : pack!.id) || (isCustom && Number(pending.coins) !== coins)) return errorResponse("Une autre recharge est déjà en attente. Termine-la avant d’en lancer une nouvelle.", 409);
        if (pending.payment_url) {
          await logAttempt(admin, user.id, "resumed", pending.id);
          return NextResponse.json({ success: true, payment_url: pending.payment_url, reference: pending.merchant_transaction_id, resumed: true });
        }
        return errorResponse("Une recharge est déjà en préparation. Réessaie dans quelques instants.", 409);
      }
      await admin.from("coin_topups").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", pending.id).eq("status", "pending");
    }

    const firstTopup = (priorPaid || []).length === 0;
    const profileCreatedAt = profile?.created_at ? new Date(profile.created_at).getTime() : 0;
    const configuredOfferStart = offer?.offer_starts_at ? new Date(offer.offer_starts_at).getTime() : profileCreatedAt;
    const offerStartAt = Math.max(profileCreatedAt, configuredOfferStart);
    const offerStillValid = Boolean(offer?.is_active && offerStartAt > 0 && Date.now() <= offerStartAt + Number(offer.duration_days || 7) * 86400000);
    const payerPhoneHash = createHash("sha256").update(phone).digest("hex");
    const [{ data: priorPhoneClaim, error: phoneClaimError }, { data: priorAccountClaim, error: accountClaimError }] = await Promise.all([
      admin.from("recharge_offer_phone_claims").select("phone_hash").eq("phone_hash", payerPhoneHash).maybeSingle(),
      admin.from("recharge_offer_claims").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]);
    if (phoneClaimError || accountClaimError) throw phoneClaimError || accountClaimError;
    const isFirstTopup = firstTopup && offerStillValid && !priorPhoneClaim && !priorAccountClaim;
    const offerBonus = isFirstTopup ? Math.min(Math.floor(coins * Number(offer?.bonus_percent || 0) / 100), Number(offer?.bonus_max_coins || 0)) : 0;

    reference = "MOSHIC" + Date.now().toString(36).toUpperCase() + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const { data: topup, error: insertError } = await admin.from("coin_topups").insert({
      user_id: user.id, pack_id: isCustom ? null : pack!.id, custom_coins: isCustom ? coins : null, coins, bonus, offer_bonus: offerBonus,
      is_first_topup: isFirstTopup, payer_phone_hash: payerPhoneHash, amount_xof: amountXof, currency: "XOF",
      status: "pending", merchant_transaction_id: reference, operator, country_code: "TG",
      payment_method: operator,
    }).select("id").single();

    if (insertError || !topup) {
      console.error("Création coin topup:", insertError);
      const databaseMessage = String(insertError?.message || "");
      if (databaseMessage.includes("Le minimum d'achat est de")) {
        return errorResponse(databaseMessage, 400);
      }
      if (databaseMessage.includes("limite par transaction") || databaseMessage.includes("limite quotidienne")) {
        return errorResponse(databaseMessage, 400);
      }
      return errorResponse("Impossible de préparer cette recharge.", 500);
    }
    topupId = topup.id;
    await logAttempt(admin, user.id, "created", topup.id, { amount_xof: amountXof, operator });

    const publicUrl = getMoshiPublicUrl();
    const customer = splitName(profile?.full_name || profile?.username);
    const language = profile?.preferred_language === "en" ? "en" : "fr";
    const payment = await createCinetPayClient().payment.initialize({
      currency: "XOF", merchantTransactionId: reference, amount: amountXof,
      lang: language, designation: `Recharge Moshi - ${coins + bonus + offerBonus} Coins`,
      clientEmail: user.email, clientFirstName: customer.firstName, clientLastName: customer.lastName,
      clientPhoneNumber: phone,
      successUrl: `${publicUrl}/wallet/coins?reference=${encodeURIComponent(reference)}`,
      failedUrl: `${publicUrl}/wallet/coins?reference=${encodeURIComponent(reference)}&outcome=failed`,
      notifyUrl: `${publicUrl}/api/coins/topup/notify`,
      channel: "PUSH", paymentMethod: operator,
    }, "TG");

    if (!payment.transactionId || !payment.notifyToken) throw new Error("CinetPay n'a pas retourné les informations de vérification.");
    const notifyTokenHash = await hashNotifyToken(payment.notifyToken);
    const { error: updateError } = await admin.from("coin_topups").update({
      provider_transaction_id: payment.transactionId, notify_token_hash: notifyTokenHash,
      payment_url: payment.paymentUrl || null, updated_at: new Date().toISOString(),
    }).eq("id", topupId);
    if (updateError) throw updateError;

    if (payment.details?.status === "SUCCESS") {
      const status = await createCinetPayClient().payment.getStatus(payment.transactionId, "TG");
      if (status.status === "SUCCESS" && status.merchantTransactionId === reference && status.transactionId === payment.transactionId) {
        const { error: confirmError } = await admin.rpc("confirm_coin_topup", {
          p_merchant_transaction_id: reference, p_provider_transaction_id: payment.transactionId, p_paid_amount_xof: amountXof,
        });
        if (confirmError) throw confirmError;
      }
    }

    return NextResponse.json({
      success: true, payment_url: payment.paymentUrl || null, reference,
      amount_xof: amountXof, coins: coins + bonus + offerBonus,
      pack_bonus: bonus, offer_bonus: offerBonus,
      payment_status: payment.details?.status || "INITIATED",
    });
  } catch (error) {
    console.error("Moshi coin topup:", error);
    if (topupId && admin) {
      await admin.from("coin_topups").update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", topupId).in("status", ["pending"]).is("provider_transaction_id", null);
      if (userId) await logAttempt(admin, userId, "provider_init_failed", topupId);
    }
    const message = error instanceof Error ? error.message : "Erreur pendant la préparation du paiement.";
    const status = /CinetPay|identifiants|NEXT_PUBLIC_APP_URL/i.test(message) ? 503 : 500;
    return errorResponse(message, status);
  }
}

export async function DELETE(request: Request) {
  try {
    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    if (!user) return errorResponse("Authentification requise.", 401);
    const reference = new URL(request.url).searchParams.get("reference");
    if (!reference) return errorResponse("Référence manquante.");
    const admin = createAdminClient();
    const { data, error } = await admin.from("coin_topups").update({
      status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("merchant_transaction_id", reference).eq("user_id", user.id).eq("status", "pending")
      .select("id").maybeSingle();
    if (error) throw error;
    if (data) await logAttempt(admin, user.id, "cancelled", data.id);
    return NextResponse.json({ success: true, cancelled: Boolean(data) });
  } catch (error) {
    console.error("Annulation recharge:", error);
    return errorResponse("Impossible d’annuler cette recharge.", 500);
  }
}
