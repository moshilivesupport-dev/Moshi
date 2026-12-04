import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const { id } = await context.params;
    const admin = createAdminClient();
    const { data: audit, error } = await admin
      .from("viral_ai_audits")
      .select("id,audit_type,video_id,status,input_snapshot,result,score,created_at,completed_at")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;
    if (!audit) return NextResponse.json({ error: "Analyse introuvable." }, { status: 404 });
    return NextResponse.json({ success: true, audit });
  } catch (error) {
    console.error("Viral AI audit history:", error);
    return NextResponse.json({ error: "Impossible de charger cette analyse." }, { status: 503 });
  }
}
