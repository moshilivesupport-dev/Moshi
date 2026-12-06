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
    if (!reference || !transactionId || !notifyToken) return reply("Notification incomplète.", 400);

    const admin = createAdminClient();
    const { data: topup, error } = await admin.from("coin_topups")
      .select("id,user_id,amount_xof,status,merchant_transaction_id,provider_transaction_id,notify_token_hash")
      .eq("merchant_transaction_id", reference).maybeSingle();
    if (error) {
      console.error("Coin topup notification lookup:", error);
      return reply("Erreur de vérification.", 500);
    }
    if (!topup) return reply("Recharge inconnue.", 404);
    if (topup.status === "paid") return reply("Recharge déjà confirmée.");
    if (!topup.provider_transaction_id || !topup.notify_token_hash) {
      return reply("Recharge non initialisée.", 409);
    }
    if (topup.provider_transaction_id !== transactionId) return reply("Identifiant de transaction incorrect.", 401);

    const receivedHash = await hashNotifyToken(notifyToken);
    if (!safeEqual(topup.notify_token_hash, receivedHash)) return reply("Jeton de notification invalide.", 401);

    const provider = await createCinetPayClient().payment.getStatus(transactionId, "TG");
    if (provider.merchantTransactionId !== reference || provider.transactionId !== transactionId) {
      return reply("Les informations CinetPay ne correspondent pas.", 401);
    }

    if (provider.status === "SUCCESS") {
      const { data: confirmed, error: confirmError } = await admin.rpc("confirm_coin_topup", {
        p_merchant_transaction_id: reference,
        p_provider_transaction_id: transactionId,
        p_paid_amount_xof: Number(topup.amount_xof),
      });
      if (confirmError || confirmed !== true) {
        console.error("Confirmation recharge coins:", confirmError);
        return reply("Impossible de confirmer la recharge.", 500);
      }
      const { data: creditedTopup } = await admin.from("coin_topups")
        .select("coins,bonus,offer_bonus,debt_recovered")
        .eq("id", topup.id)
        .maybeSingle();
      const grossCoins = Number(creditedTopup?.coins || 0) + Number(creditedTopup?.bonus || 0) + Number(creditedTopup?.offer_bonus || 0);
      const recoveredDebt = Number(creditedTopup?.debt_recovered || 0);
      const netCoins = Math.max(0, grossCoins - recoveredDebt);
      await admin.from("coin_topup_attempts").insert({ user_id: topup.user_id, topup_id: topup.id, action: "webhook_success", metadata: { provider_transaction_id: transactionId, net_coins_credited: netCoins, debt_recovered: recoveredDebt } });
      await admin.from("notifications").insert({
        user_id: topup.user_id,
        title: "Recharge de coins confirmée",
        body: recoveredDebt > 0
          ? netCoins.toLocaleString("fr-FR") + " coins ajoutés ; " + recoveredDebt.toLocaleString("fr-FR") + " coins utilisés pour régulariser un remboursement antérieur."
          : netCoins.toLocaleString("fr-FR") + " coins ont été ajoutés à ton portefeuille Moshi.",
        type: "coin_topup",
        data: { topup_id: topup.id, net_coins_credited: netCoins, debt_recovered: recoveredDebt },
        target_url: "/wallet/coins",
      });
      return reply("Recharge confirmée.");
    }

    if (["FAILED", "TRANSACTION_EXIST", "INSUFFICIENT_BALANCE", "EXPIRED"].includes(provider.status)) {
      await admin.from("coin_topups").update({ status: provider.status === "EXPIRED" ? "expired" : "failed", updated_at: new Date().toISOString() })
        .eq("id", topup.id).in("status", ["pending"]);
      await admin.from("coin_topup_attempts").insert({ user_id: topup.user_id, topup_id: topup.id, action: "webhook_failure", metadata: { provider_status: provider.status } });
      return reply("Paiement refusé ou expiré.");
    }
    return reply("Paiement toujours en attente.");
  } catch (error) {
    console.error("CinetPay coin topup notification:", error);
    return reply("Erreur pendant le traitement de la notification.", 500);
  }
}
