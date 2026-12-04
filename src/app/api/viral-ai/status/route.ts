import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: adminRecord, error: adminCheckError } = await admin
      .from("admin_users")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (adminCheckError) throw adminCheckError;
    const isAdmin = Boolean(adminRecord);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);

    const [subscriptionResult, usageResult, auditsResult] = await Promise.all([
      admin.from("viral_ai_subscriptions")
        .select("status,current_period_start,current_period_end,cancel_at_period_end,amount_xof,currency")
        .eq("user_id", user.id)
        .maybeSingle(),
      admin.from("viral_ai_usage")
        .select("video_audits,account_audits")
        .eq("user_id", user.id)
        .eq("month_start", monthStart)
        .maybeSingle(),
      admin.from("viral_ai_audits")
        .select("id,audit_type,video_id,status,score,created_at,completed_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (subscriptionResult.error) throw subscriptionResult.error;
    if (usageResult.error) throw usageResult.error;
    if (auditsResult.error) throw auditsResult.error;

    const subscription = subscriptionResult.data;
    const periodEnd = subscription?.current_period_end
      ? new Date(subscription.current_period_end)
      : null;
    const subscriptionActive = subscription?.status === "active" && !!periodEnd && periodEnd > now;
    const active = isAdmin || subscriptionActive;

    return NextResponse.json({
      success: true,
      isAdmin,
      subscription: isAdmin
        ? { status: "admin", active: true, current_period_end: null, cancel_at_period_end: false }
        : subscription ? { ...subscription, active } : { status: "inactive", active: false },
      usage: {
        videoAudits: usageResult.data?.video_audits ?? 0,
        videoLimit: isAdmin ? null : 30,
        accountAudits: usageResult.data?.account_audits ?? 0,
        accountLimit: isAdmin ? null : 2,
        monthStart,
      },
      history: auditsResult.data ?? [],
    });
  } catch (error) {
    console.error("Viral AI status:", error);
    return NextResponse.json({ error: "Impossible de charger Viral AI." }, { status: 503 });
  }
}
