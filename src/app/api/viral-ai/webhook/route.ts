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
      const { data: activated, error: activationError } = await admin.rpc(
        "confirm_viral_ai_payment",
        {
          p_payment_id: payment.id,
          p_provider_transaction_id: transactionId,
          p_raw_response: provider,
        }
      );
      if (activationError) throw activationError;
      if (activated !== true) return reply("Abonnement déjà activé.");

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

      const { data: existingSubscription, error: subError } = await admin
        .from("viral_ai_subscriptions")
        .select("id,current_period_end")
        .eq("user_id", payment.user_id)
        .maybeSingle();
      if (subError) throw subError;
      const end = existingSubscription?.current_period_end
        ? new Date(existingSubscription.current_period_end)
        : null;
      if (!end || end <= new Date()) {
        if (existingSubscription) {
          const { error: pastDueError } = await admin
            .from("viral_ai_subscriptions")
            .update({ status: "past_due", amount_xof: payment.amount_xof, updated_at: new Date().toISOString() })
            .eq("id", existingSubscription.id);
          if (pastDueError) throw pastDueError;
        } else {
          const { error: pastDueError } = await admin.from("viral_ai_subscriptions").insert({
            user_id: payment.user_id,
            status: "past_due",
            price_usd: 6,
            amount_xof: payment.amount_xof,
            currency: "XOF",
            provider: "cinetpay",
          });
          if (pastDueError) throw pastDueError;
        }
      }
      return reply("Paiement refusé.");
    }

    return reply("Paiement toujours en attente.");
  } catch (error) {
    console.error("Viral AI webhook:", error);
    return reply("Erreur pendant la vérification du paiement.", 500);
  }
}
