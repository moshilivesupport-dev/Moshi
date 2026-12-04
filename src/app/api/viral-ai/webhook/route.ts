import { NextResponse } from "next/server";
import { parseNotification } from "cinetpay-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createCinetPayClient, hashNotifyToken, safeEqual } from "@/lib/payments/cinetpay";

export const dynamic = "force-dynamic";

function reply(message: string, status = 200) {
  return NextResponse.json({ success: status < 400, message }, { status });
}

async function readBody(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw) throw new Error("Notification vide.");
  try { return JSON.parse(raw); }
  catch { return Object.fromEntries(new URLSearchParams(raw).entries()); }
}

export async function POST(request: Request) {
  try {
    const notification = parseNotification(await readBody(request));
    const reference = notification.merchantTransactionId;
    const transactionId = notification.transactionId;
    const notifyToken = notification.notifyToken;
    if (!reference || !transactionId || !notifyToken) {
      return reply("Notification incomplète.", 400);
    }

    const admin = createAdminClient();
    const { data: payment, error: lookupError } = await admin
      .from("viral_ai_payments")
      .select("id,user_id,merchant_transaction_id,provider_transaction_id,notify_token_hash,status,amount_xof")
      .eq("merchant_transaction_id", reference)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!payment) return reply("Transaction inconnue.", 404);
    if (payment.status === "accepted") return reply("Abonnement déjà activé.");
    if (!payment.provider_transaction_id || !payment.notify_token_hash) {
      return reply("Paiement non initialisé correctement.", 409);
    }
    if (payment.provider_transaction_id !== transactionId) {
      return reply("Identifiant de transaction incorrect.", 401);
    }
    const receivedHash = await hashNotifyToken(notifyToken);
    if (!safeEqual(payment.notify_token_hash, receivedHash)) {
      return reply("Jeton de notification invalide.", 401);
    }

    const provider = await createCinetPayClient().payment.getStatus(transactionId, "TG");
    if (provider.merchantTransactionId !== reference || provider.transactionId !== transactionId) {
      return reply("Les informations du fournisseur ne correspondent pas.", 401);
    }

    if (provider.status === "SUCCESS") {
      const { data: current, error: currentError } = await admin
        .from("viral_ai_subscriptions")
        .select("current_period_end")
        .eq("user_id", payment.user_id)
        .maybeSingle();
      if (currentError) throw currentError;

      const now = new Date();
      const oldEnd = current?.current_period_end ? new Date(current.current_period_end) : null;
      const periodStart = oldEnd && oldEnd > now ? oldEnd : now;
      const periodEnd = new Date(periodStart.getTime() + 30 * 24 * 60 * 60 * 1000);

      const { error: subscriptionError } = await admin
        .from("viral_ai_subscriptions")
        .upsert({
          user_id: payment.user_id,
          status: "active",
          price_usd: 6,
          amount_xof: payment.amount_xof,
          currency: "XOF",
          provider: "cinetpay",
          current_period_start: periodStart.toISOString(),
          current_period_end: periodEnd.toISOString(),
          cancel_at_period_end: false,
          last_payment_reference: reference,
          provider_transaction_id: transactionId,
          updated_at: now.toISOString(),
        }, { onConflict: "user_id" });
      if (subscriptionError) throw subscriptionError;

      const { error: paymentUpdateError } = await admin
        .from("viral_ai_payments")
        .update({ status: "accepted", raw_response: provider, verified_at: now.toISOString() })
        .eq("id", payment.id)
        .eq("status", "pending");
      if (paymentUpdateError) throw paymentUpdateError;

      await admin.from("notifications").insert({
        user_id: payment.user_id,
        title: "Viral AI activé",
        body: "Ton accès Viral AI est actif pour 30 jours.",
        type: "viral_ai_subscription",
        data: { reference },
        target_url: "/viral-ai",
      });
      return reply("Abonnement Viral AI activé.");
    }

    if (["FAILED", "TRANSACTION_EXIST", "INSUFFICIENT_BALANCE"].includes(provider.status)) {
      const { error: failError } = await admin
        .from("viral_ai_payments")
        .update({ status: "refused", raw_response: provider })
        .eq("id", payment.id)
        .eq("status", "pending");
      if (failError) throw failError;
      return reply("Paiement refusé.");
    }

    return reply("Paiement toujours en attente.");
  } catch (error) {
    console.error("Viral AI webhook:", error);
    return reply("Erreur pendant la vérification du paiement.", 500);
  }
}
