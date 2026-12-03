import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    const { data, error } = await supabase.from("account_deletion_requests")
      .select("id,status,requested_at,scheduled_for")
      .eq("user_id", user.id).eq("status", "pending")
      .order("requested_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return NextResponse.json({ request: data || null });
  } catch (error) {
    console.error("GET account deletion:", error);
    return NextResponse.json({ error: "Impossible de vérifier la demande." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.email) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    const body = await request.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    const reason = typeof body?.reason === "string" ? body.reason.slice(0, 500) : null;
    const understood = body?.understood === true;
    if (!password) return NextResponse.json({ error: "Mot de passe requis." }, { status: 400 });
    if (!understood) return NextResponse.json({ error: "Confirme que tu comprends le délai de 30 jours." }, { status: 400 });

    const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password });
    if (verifyError) return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });

    const { data, error } = await supabase.rpc("request_account_deletion", { p_reason: reason });
    if (error) return NextResponse.json({ error: error.message || "Impossible de programmer la suppression." }, { status: 409 });
    const row = Array.isArray(data) ? data[0] : data;
    return NextResponse.json({ success: true, request: row }, { status: 201 });
  } catch (error) {
    console.error("POST account deletion:", error);
    return NextResponse.json({ error: "Erreur pendant la demande de suppression." }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    const { data, error } = await supabase.rpc("cancel_account_deletion");
    if (error) throw error;
    return NextResponse.json({ success: data === true });
  } catch (error) {
    console.error("DELETE account deletion request:", error);
    return NextResponse.json({ error: "Impossible d’annuler la suppression." }, { status: 500 });
  }
}
