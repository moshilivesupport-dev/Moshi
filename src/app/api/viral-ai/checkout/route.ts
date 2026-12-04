import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createCinetPayClient,
  getMoshiPublicUrl,
  normalizeTogoPhone,
  hashNotifyToken,
} from "@/lib/payments/cinetpay";
import { getXofDisplayRates } from "@/lib/currency-rates";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Connecte-toi pour activer Viral AI." }, { status: 401 });
    }
    const admin = createAdminClient();
    const { data: adminRecord, error: adminCheckError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (adminCheckError) throw adminCheckError;
    if (adminRecord) {
      return NextResponse.json({ error: "Viral AI est déjà offert aux administrateurs Moshi." }, { status: 409 });
    }

    if (!user.email) {
      return NextResponse.json({ error: "Une adresse e-mail est nécessaire au paiement." }, { status: 400 });
    }

    const rates = await getXofDisplayRates();
    const usdRate = rates.rates.USD;
    if (!Number.isFinite(usdRate) || usdRate <= 0) {
      return NextResponse.json({ error: "Le taux USD/XOF est indisponible. Réessaie plus tard." }, { status: 503 });
    }
    const amountXof = Math.round((6 / usdRate) / 50) * 50;
    if (!Number.isSafeInteger(amountXof) || amountXof < 100) {
      return NextResponse.json({ error: "Le montant de l'abonnement est momentanément indisponible." }, { status: 503 });
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("full_name,phone")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const reference = "MOSHIVIRAL" + Date.now().toString(36).toUpperCase()
      + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const names = (profile?.full_name || "Moshi Creator").trim().split(/\s+/);
    const base = getMoshiPublicUrl();
    const payment = await createCinetPayClient().payment.initialize({
      currency: "XOF",
      merchantTransactionId: reference,
      amount: amountXof,
      lang: "fr",
      designation: "Abonnement mensuel Viral AI Moshi",
      clientEmail: user.email,
      clientFirstName: names[0] || "Moshi",
      clientLastName: names.slice(1).join(" ") || "Creator",
      clientPhoneNumber: normalizeTogoPhone(profile?.phone),
      successUrl: base + "/viral-ai?payment=success&reference=" + encodeURIComponent(reference),
      failedUrl: base + "/viral-ai?payment=failed&reference=" + encodeURIComponent(reference),
      notifyUrl: base + "/api/viral-ai/webhook",
      channel: "PUSH",
    }, "TG");

    if (!payment.notifyToken || !payment.transactionId || !payment.paymentUrl) {
      throw new Error("CinetPay n'a pas retourné les informations de paiement nécessaires.");
    }

    const { error: insertError } = await admin.from("viral_ai_payments").insert({
      user_id: user.id,
      merchant_transaction_id: reference,
      provider_transaction_id: payment.transactionId,
      notify_token_hash: await hashNotifyToken(payment.notifyToken),
      amount_xof: amountXof,
      currency: "XOF",
      status: "pending",
    });
    if (insertError) throw insertError;

    return NextResponse.json({
      success: true,
      paymentUrl: payment.paymentUrl,
      reference,
      amountXof,
      priceUsd: 6,
      exchangeRateDate: rates.rateDate,
    });
  } catch (error) {
    console.error("Viral AI checkout:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Paiement Viral AI indisponible.",
    }, { status: 503 });
  }
}
