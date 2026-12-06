import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Authentification requise." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: adminRecord, error: adminError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (adminError) throw adminError;
    if (!adminRecord) {
      return NextResponse.json({ success: false, error: "Action réservée à l’administration Moshi." }, { status: 403 });
    }

    const body = await request.json().catch(() => null) as {
      merchantTransactionId?: unknown;
      refundReference?: unknown;
      refundedAmountXof?: unknown;
      externallyConfirmed?: unknown;
    } | null;

    const merchantTransactionId = typeof body?.merchantTransactionId === "string" ? body.merchantTransactionId.trim() : "";
    const refundReference = typeof body?.refundReference === "string" ? body.refundReference.trim() : "";
    const refundedAmountXof = body?.refundedAmountXof;

    if (!merchantTransactionId || merchantTransactionId.length > 128) {
      return NextResponse.json({ success: false, error: "Référence de recharge invalide." }, { status: 400 });
    }
    if (!refundReference || refundReference.length < 3 || refundReference.length > 160) {
      return NextResponse.json({ success: false, error: "Référence du remboursement CinetPay invalide." }, { status: 400 });
    }
    if (!Number.isSafeInteger(refundedAmountXof) || Number(refundedAmountXof) <= 0) {
      return NextResponse.json({ success: false, error: "Le montant remboursé doit être un entier positif en FCFA." }, { status: 400 });
    }
    if (body?.externallyConfirmed !== true) {
      return NextResponse.json({
        success: false,
        error: "Confirme d’abord le remboursement dans le compte marchand CinetPay. Cette route enregistre le remboursement déjà effectué ; elle n’envoie pas d’argent.",
      }, { status: 409 });
    }

    const { data: topupRecord, error: topupLookupError } = await admin
      .from("coin_topups")
      .select("id,user_id")
      .eq("merchant_transaction_id", merchantTransactionId)
      .maybeSingle();
    if (topupLookupError) throw topupLookupError;
    if (!topupRecord) return NextResponse.json({ success: false, error: "Recharge introuvable." }, { status: 404 });

    const { data: result, error: refundError } = await admin.rpc("reverse_coin_topup", {
      p_merchant_transaction_id: merchantTransactionId,
      p_refund_reference: refundReference,
      p_refunded_amount_xof: Number(refundedAmountXof),
    });
    if (refundError) {
      console.error("Moshi coin refund reversal:", refundError);
      return NextResponse.json({ success: false, error: refundError.message || "Impossible d’enregistrer le remboursement." }, { status: 409 });
    }

    if (!Boolean((result as Record<string, unknown> | null)?.already_refunded)) {
      const recovered = Number((result as Record<string, unknown> | null)?.coins_recovered || 0);
      const debt = Number((result as Record<string, unknown> | null)?.coins_debt_created || 0);
      await admin.from("notifications").insert({
        user_id: topupRecord.user_id,
        title: "Remboursement de recharge enregistré",
        body: "Le remboursement de ta recharge a été confirmé. " +
          recovered.toLocaleString("fr-FR") + " coins restants ont été retirés." +
          (debt > 0 ? " " + debt.toLocaleString("fr-FR") + " coins déjà utilisés seront régularisés sur tes prochaines recharges." : ""),
        type: "coin_topup_refund",
        data: { topup_id: topupRecord.id, coins_recovered: recovered, coins_debt_created: debt },
        target_url: "/wallet/coins",
      });
    }

    await admin.from("admin_activity_logs").insert({
      admin_id: user.id,
      action: "coin_topup_refund_recorded",
      target_type: "coin_topup",
      target_id: merchantTransactionId,
      details: {
        refund_reference: refundReference,
        refunded_amount_xof: Number(refundedAmountXof),
        reversal: result,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Remboursement enregistré. Les coins restants ont été retirés ; les coins déjà dépensés sont récupérés sur les prochaines recharges.",
      result,
    });
  } catch (error) {
    console.error("Moshi admin coin refund:", error);
    return NextResponse.json({ success: false, error: "Impossible de traiter ce remboursement." }, { status: 500 });
  }
}
