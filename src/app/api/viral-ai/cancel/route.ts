import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST() {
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
    if (adminRecord) {
      return NextResponse.json({ error: "L'accès Viral AI administrateur est gratuit et ne nécessite aucun renouvellement." }, { status: 409 });
    }

    const { data: subscription, error: lookupError } = await admin
      .from("viral_ai_subscriptions")
      .select("id,status,current_period_end")
      .eq("user_id", user.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!subscription || subscription.status !== "active") {
      return NextResponse.json({ error: "Aucun abonnement actif à arrêter." }, { status: 404 });
    }

    const { error: updateError } = await admin
      .from("viral_ai_subscriptions")
      .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq("id", subscription.id);
    if (updateError) throw updateError;

    return NextResponse.json({
      success: true,
      message: "Le renouvellement manuel est désactivé. Ton accès reste actif jusqu'à la fin de la période payée.",
      currentPeriodEnd: subscription.current_period_end,
    });
  } catch (error) {
    console.error("Viral AI cancellation:", error);
    return NextResponse.json({ error: "Impossible d'arrêter le renouvellement." }, { status: 503 });
  }
}
