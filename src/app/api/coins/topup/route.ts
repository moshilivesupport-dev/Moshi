import { NextResponse } from "next/server";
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

export async function POST(request: Request) {
  let reference: string | null = null;
  let topupId: string | null = null;

  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return errorResponse("Connecte-toi pour recharger tes coins.", 401);
    if (!user.email) return errorResponse("Une adresse e-mail est nécessaire pour le paiement.", 400);

    const body = await request.json().catch(() => null) as { packId?: string; phone?: string } | null;
    const packId = String(body?.packId || "");
    const phone = normalizeTogoPhone(String(body?.phone || ""));
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(packId)) {
      return errorResponse("Pack de coins invalide.");
    }
    if (!phone) return errorResponse("Saisis un numéro Mobile Money togolais valide avec ses 8 chiffres ou +228.");

    const admin = createAdminClient();
    const [{ data: pack, error: packError }, { data: profile, error: profileError }] = await Promise.all([
      admin.from("coin_packs").select("id,name,coins,price_fcfa,bonus,is_active").eq("id", packId).eq("is_active", true).maybeSingle(),
      admin.from("profiles").select("full_name,username,preferred_language").eq("id", user.id).maybeSingle(),
    ]);
    if (packError || !pack) return errorResponse("Ce pack de coins n'est plus disponible.", 404);
    if (profileError) return errorResponse("Impossible de charger ton profil de paiement.", 500);

    const amountXof = Number(pack.price_fcfa);
    const coins = Number(pack.coins);
    const bonus = Number(pack.bonus || 0);
    if (!Number.isSafeInteger(amountXof) || amountXof < 750 || amountXof > 2500000 ||
        !Number.isSafeInteger(coins) || coins < 1000 || !Number.isSafeInteger(bonus) || bonus < 0) {
      return errorResponse("Ce pack possède un montant ou un nombre de coins invalide.", 409);
    }

    const { data: pending } = await admin.from("coin_topups")
      .select("id,pack_id,merchant_transaction_id,payment_url,created_at")
      .eq("user_id", user.id).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();

    if (pending) {
      const age = Date.now() - new Date(pending.created_at).getTime();
      if (age < 15 * 60 * 1000) {
        if (pending.pack_id !== pack.id) return errorResponse("Une autre recharge est déjà en attente. Termine-la avant d’en lancer une nouvelle.", 409);
        if (pending.payment_url) {
          return NextResponse.json({ success: true, payment_url: pending.payment_url, reference: pending.merchant_transaction_id, resumed: true });
        }
        return errorResponse("Une recharge est déjà en préparation. Réessaie dans quelques instants.", 409);
      }
      await admin.from("coin_topups").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", pending.id).eq("status", "pending");
    }

    reference = "MOSHIC" + Date.now().toString(36).toUpperCase() + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const { data: topup, error: insertError } = await admin.from("coin_topups").insert({
      user_id: user.id,
      pack_id: pack.id,
      coins,
      bonus,
      amount_xof: amountXof,
      currency: "XOF",
      status: "pending",
      merchant_transaction_id: reference,
    }).select("id").single();

    if (insertError || !topup) {
      console.error("Création coin topup:", insertError);
      return errorResponse("Impossible de préparer cette recharge.", 500);
    }
    topupId = topup.id;

    const publicUrl = getMoshiPublicUrl();
    const customer = splitName(profile?.full_name || profile?.username);
    const language = profile?.preferred_language === "en" ? "en" : "fr";
    const client = createCinetPayClient();
    const payment = await client.payment.initialize({
      currency: "XOF",
      merchantTransactionId: reference,
      amount: amountXof,
      lang: language,
      designation: `Recharge Moshi - ${coins + bonus} Coins`,
      clientEmail: user.email,
      clientFirstName: customer.firstName,
      clientLastName: customer.lastName,
      clientPhoneNumber: phone,
      successUrl: `${publicUrl}/wallet/coins?reference=${encodeURIComponent(reference)}`,
      failedUrl: `${publicUrl}/wallet/coins?reference=${encodeURIComponent(reference)}&outcome=failed`,
      notifyUrl: `${publicUrl}/api/coins/topup/notify`,
      channel: "PUSH",
    }, "TG");

    if (!payment.transactionId || !payment.notifyToken) {
      throw new Error("CinetPay n'a pas retourné les informations de vérification.");
    }

    const notifyTokenHash = await hashNotifyToken(payment.notifyToken);
    const { error: updateError } = await admin.from("coin_topups").update({
      provider_transaction_id: payment.transactionId,
      notify_token_hash: notifyTokenHash,
      payment_url: payment.paymentUrl || null,
      updated_at: new Date().toISOString(),
    }).eq("id", topupId);
    if (updateError) throw updateError;

    if (payment.details?.status === "SUCCESS") {
      const status = await client.payment.getStatus(payment.transactionId, "TG");
      if (status.status === "SUCCESS" && status.merchantTransactionId === reference && status.transactionId === payment.transactionId) {
        const { error: confirmError } = await admin.rpc("confirm_coin_topup", {
          p_merchant_transaction_id: reference,
          p_provider_transaction_id: payment.transactionId,
          p_paid_amount_xof: amountXof,
        });
        if (confirmError) throw confirmError;
      }
    }

    return NextResponse.json({
      success: true,
      payment_url: payment.paymentUrl || null,
      reference,
      amount_xof: amountXof,
      coins: coins + bonus,
      payment_status: payment.details?.status || "INITIATED",
    });
  } catch (error) {
    console.error("Moshi coin topup:", error);
    if (topupId) {
      try {
        const admin = createAdminClient();
        await admin.from("coin_topups").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", topupId).eq("status", "pending").is("provider_transaction_id", null);
      } catch { /* Keep the original error. */ }
    }
    const message = error instanceof Error ? error.message : "Erreur pendant la préparation du paiement.";
    const status = /CinetPay|identifiants|NEXT_PUBLIC_APP_URL/i.test(message) ? 503 : 500;
    return errorResponse(message, status);
  }
}
