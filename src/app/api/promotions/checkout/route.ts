import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createCinetPayClient, getMoshiPublicUrl, normalizeTogoPhone, hashNotifyToken } from "@/lib/payments/cinetpay";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Connecte-toi pour promouvoir une vidéo." }, { status: 401 });
    if (!user.email) return NextResponse.json({ error: "Une adresse e-mail est nécessaire au paiement." }, { status: 400 });

    const body = await request.json();
    const videoId = String(body.videoId || "");
    const budget = Number(body.budgetXof);
    const duration = Number(body.durationDays);
    const minAge = body.minAge == null ? null : Number(body.minAge);
    const maxAge = body.maxAge == null ? null : Number(body.maxAge);
    const country = typeof body.country === "string" ? body.country.trim().slice(0,80) : null;
    const interests = Array.isArray(body.interests) ? body.interests.filter((x: unknown) => typeof x === "string").slice(0,12).map((x: string) => x.slice(0,40)) : [];

    if (!videoId || !Number.isSafeInteger(budget) || budget < 1000 || budget > 2500000 || !Number.isInteger(duration) || duration < 1 || duration > 30) {
      return NextResponse.json({ error: "Budget (1 000 à 2 500 000 FCFA) ou durée invalide." }, { status: 400 });
    }
    if ((minAge !== null && (minAge < 18 || minAge > 100)) || (maxAge !== null && (maxAge < 18 || maxAge > 100)) || (minAge !== null && maxAge !== null && minAge > maxAge)) {
      return NextResponse.json({ error: "Tranche d'âge invalide." }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: video, error: videoError } = await admin.from("videos").select("id,user_id,status,product_id").eq("id",videoId).maybeSingle();
    if (videoError) throw videoError;
    if (!video || video.user_id !== user.id || video.status !== "published" || video.product_id) {
      return NextResponse.json({ error: "Seules tes vidéos publiques sans article associé peuvent être promues." }, { status: 403 });
    }

    const { data: profile, error: profileError } = await admin.from("profiles").select("full_name,phone").eq("id",user.id).maybeSingle();
    if (profileError) throw profileError;
    const name = (profile?.full_name || "Moshi Creator").trim().split(/\s+/);
    const reference = "MOSHIPROMO" + Date.now().toString(36).toUpperCase() + crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
    const reach = Math.round(budget / 12);
    const { data: campaign, error: insertError } = await admin.from("video_promotions").insert({
      video_id: videoId, user_id: user.id, budget_xof: budget, duration_days: duration,
      target_country: country, min_age: minAge, max_age: maxAge, interests,
      estimated_reach_min: Math.max(0,Math.round(reach*0.7)), estimated_reach_max: Math.round(reach*1.3),
      status: "pending_payment", payment_reference: reference
    }).select("id").single();
    if (insertError) throw insertError;

    const baseUrl = getMoshiPublicUrl();
    const payment = await createCinetPayClient().payment.initialize({
      currency: "XOF", merchantTransactionId: reference, amount: budget,
      lang: "fr", designation: "Promotion vidéo Moshi",
      clientEmail: user.email, clientFirstName: name[0] || "Moshi", clientLastName: name.slice(1).join(" ") || "Creator",
      clientPhoneNumber: normalizeTogoPhone(profile?.phone),
      successUrl: `${baseUrl}/promote/result?reference=${encodeURIComponent(reference)}`,
      failedUrl: `${baseUrl}/promote/result?reference=${encodeURIComponent(reference)}&outcome=failed`,
      notifyUrl: `${baseUrl}/api/cinetpay/notify`, channel: "PUSH"
    }, "TG");

    if (!payment.notifyToken || !payment.transactionId || !payment.paymentUrl) throw new Error("CinetPay n'a pas retourné les informations de paiement nécessaires.");
    const tokenHash = await hashNotifyToken(payment.notifyToken);
    const { error: saveError } = await admin.from("video_promotions").update({
      provider_transaction_id: payment.transactionId, notify_token_hash: tokenHash, provider_version: "v1"
    }).eq("id",campaign.id);
    if (saveError) throw saveError;
    return NextResponse.json({ success: true, paymentUrl: payment.paymentUrl, reference, campaignId: campaign.id });
  } catch (error) {
    console.error("Promotion payment initialization:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Paiement de promotion indisponible." }, { status: 503 });
  }
}
