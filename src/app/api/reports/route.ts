import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
const TARGET_TYPES = new Set(["live", "chat_message", "user"]);
const REASONS = new Set(["spam", "harassment", "hate", "nudity", "violence", "scam", "copyright", "other"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Connecte-toi pour envoyer un signalement." }, { status: 401 });
  try {
    const body = await request.json();
    const targetType = String(body.target_type || "");
    const targetId = String(body.target_id || "").trim();
    const reason = String(body.reason || "");
    const liveId = body.live_id == null ? null : String(body.live_id);
    const reportedUserId = body.reported_user_id == null ? null : String(body.reported_user_id);
    const details = typeof body.details === "string" ? body.details.trim().slice(0, 2000) : null;
    if (!TARGET_TYPES.has(targetType) || !targetId || targetId.length > 200 || !REASONS.has(reason)) return NextResponse.json({ error: "Les informations du signalement sont invalides." }, { status: 400 });
    if ((liveId && !UUID.test(liveId)) || (reportedUserId && !UUID.test(reportedUserId))) return NextResponse.json({ error: "La cible du signalement est invalide." }, { status: 400 });
    if (reportedUserId === user.id || (targetType === "user" && targetId === user.id)) return NextResponse.json({ error: "Tu ne peux pas te signaler toi-même." }, { status: 400 });
    const { error } = await supabase.from("content_reports").insert({ reporter_id: user.id, target_type: targetType, target_id: targetId, live_id: liveId, reported_user_id: reportedUserId, reason, details: details || null });
    if (error) {
      if (error.code === "23505" || error.message?.includes("REPORT_RATE_LIMITED")) return NextResponse.json({ error: "Tu as déjà signalé cette cible récemment. Réessaie un peu plus tard." }, { status: 429 });
      console.error("Création du signalement:", error);
      return NextResponse.json({ error: "Le signalement n’a pas pu être enregistré." }, { status: 500 });
    }
    return NextResponse.json({ success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Requête de signalement invalide:", error);
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
}
