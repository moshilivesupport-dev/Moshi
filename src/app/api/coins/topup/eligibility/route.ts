import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeTogoPhone } from "@/lib/payments/cinetpay";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const client = await createClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return NextResponse.json({ eligible: false, error: "Authentification requise." }, { status: 401 });

    const body = await request.json().catch(() => null) as { phone?: unknown } | null;
    const phone = typeof body?.phone === "string" ? normalizeTogoPhone(body.phone) : undefined;
    const admin = createAdminClient();
    const [{ data: profile, error: profileError }, { data: offer, error: offerError }, { data: paidRows, error: paidError }, { data: accountClaim, error: claimError }, { data: operatorRows, error: operatorError }] = await Promise.all([
      admin.from("profiles").select("created_at").eq("id", user.id).maybeSingle(),
      admin.from("recharge_offers").select("is_active,bonus_percent,bonus_max_coins,duration_days,offer_starts_at").eq("id", true).maybeSingle(),
      admin.from("coin_topups").select("id").eq("user_id", user.id).in("status", ["paid", "refunded"]).limit(1),
      admin.from("recharge_offer_claims").select("user_id").eq("user_id", user.id).maybeSingle(),
      admin.from("payment_limits").select("operator").eq("is_active", true).in("operator", ["TMONEY_TG", "MOOV_TG"]).order("operator"),
    ]);
    if (profileError || offerError || paidError || claimError || operatorError) throw profileError || offerError || paidError || claimError || operatorError;

    const profileCreatedAt = profile?.created_at ? new Date(profile.created_at).getTime() : 0;
    const configuredStartAt = offer?.offer_starts_at ? new Date(offer.offer_starts_at).getTime() : profileCreatedAt;
    const startAt = Math.max(profileCreatedAt, configuredStartAt);
    const endAt = startAt > 0 ? startAt + Number(offer?.duration_days || 0) * 86400000 : 0;
    let phoneAlreadyUsed = false;
    if (phone) {
      const phoneHash = createHash("sha256").update(phone).digest("hex");
      const { data: phoneClaim, error: phoneClaimError } = await admin
        .from("recharge_offer_phone_claims")
        .select("phone_hash")
        .eq("phone_hash", phoneHash)
        .maybeSingle();
      if (phoneClaimError) throw phoneClaimError;
      phoneAlreadyUsed = Boolean(phoneClaim);
    }

    const eligible = Boolean(
      offer?.is_active &&
      !(paidRows || []).length &&
      !accountClaim &&
      !phoneAlreadyUsed &&
      endAt > Date.now()
    );

    return NextResponse.json({
      eligible,
      offerEndsAt: endAt || null,
      bonusPercent: eligible ? Number(offer?.bonus_percent || 0) : 0,
      bonusMaxCoins: eligible ? Number(offer?.bonus_max_coins || 0) : 0,
      availableOperators: (operatorRows || []).map((row) => row.operator),
    });
  } catch (error) {
    console.error("Moshi topup offer eligibility:", error);
    return NextResponse.json({ eligible: false, error: "Impossible de vérifier l’offre." }, { status: 503 });
  }
}
