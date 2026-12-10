import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { data: requests, error } = await auth.adminClient.from("artist_conversion_requests")
      .select("id,user_id,status,stage_name,genre,description,portfolio_urls,social_links,created_at,reviewed_at,admin_note")
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    const ids = [...new Set((requests || []).map(row => row.user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await auth.adminClient.from("profiles").select("id,username,full_name,avatar_url,artist_status").in("id", ids)
      : { data: [], error: null };
    if (profileError) throw profileError;
    const map = new Map((profiles || []).map(profile => [profile.id, profile]));
    return NextResponse.json({ requests: (requests || []).map(row => ({ ...row, applicant: map.get(row.user_id) || null })) }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin artist requests GET:", error);
    return NextResponse.json({ error: "Impossible de charger les candidatures Artiste." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await request.json().catch(() => null);
    const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
    const decision = typeof body?.decision === "string" ? body.decision.trim() : "";
    const note = typeof body?.adminNote === "string" ? body.adminNote.trim() : "";
    if (!UUID.test(requestId)) return NextResponse.json({ error: "Identifiant de candidature invalide." }, { status: 400 });
    if (decision !== "approved" && decision !== "rejected") return NextResponse.json({ error: "Décision invalide." }, { status: 400 });
    if (note.length > 1000) return NextResponse.json({ error: "La note ne doit pas dépasser 1000 caractères." }, { status: 400 });
    const { data, error } = await auth.adminClient.rpc("admin_review_artist_conversion_request", {
      p_request_id: requestId, p_decision: decision, p_admin_id: auth.user.id, p_admin_note: note || null,
    });
    if (error) {
      const message = error.message || "";
      const status = /déjà été traitée/i.test(message) ? 409 : /introuvable/i.test(message) ? 404 : /accès administrateur/i.test(message) ? 403 : 500;
      return NextResponse.json({ error: status === 409 ? "Cette demande a déjà été traitée." : status === 404 ? "Demande introuvable." : status === 403 ? "Accès administrateur refusé." : "Impossible d’enregistrer la décision." }, { status });
    }
    return NextResponse.json({ success: true, result: data, message: decision === "approved" ? "Artiste approuvé : badge activé." : "Candidature Artiste refusée." }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin artist requests POST:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}
