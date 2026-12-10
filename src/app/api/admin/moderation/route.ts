import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = auth.adminClient;
  const [videos, comments, contentReports] = await Promise.all([
    admin.from("video_reports").select("id,video_id,reporter_id,reason,status,created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("video_comment_reports").select("id,comment_id,reporter_id,reason,status,created_at").order("created_at", { ascending: false }).limit(100),
    admin.from("content_reports").select("id,target_type,target_id,live_id,reported_user_id,reporter_id,reason,details,status,created_at").order("created_at", { ascending: false }).limit(100),
  ]);
  if (videos.error || comments.error || contentReports.error) {
    console.error("File modération:", videos.error || comments.error || contentReports.error);
    return NextResponse.json({ error: "Impossible de charger la file de modération." }, { status: 500 });
  }
  return NextResponse.json(
    { videos: videos.data || [], comments: comments.data || [], contentReports: contentReports.data || [] },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const body = await request.json();
    const type = body.type === "comment" ? "comment" : body.type === "content" ? "content" : "video";
    const id = String(body.id || "");
    const status = String(body.status || "");
    if (!id || !["reviewing", "actioned", "dismissed", "resolved", "rejected", "pending"].includes(status)) {
      return NextResponse.json({ error: "Mise à jour invalide." }, { status: 400 });
    }
    const table = type === "content" ? "content_reports" : type === "comment" ? "video_comment_reports" : "video_reports";
    const isFinalStatus = ["actioned", "dismissed", "resolved", "rejected"].includes(status);
    const updatePayload = type === "content"
      ? {
          status,
          resolved_by: isFinalStatus ? auth.user.id : null,
          resolved_at: isFinalStatus ? new Date().toISOString() : null,
        }
      : { status };
    const { data: updated, error } = await auth.adminClient
      .from(table)
      .update(updatePayload)
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) return NextResponse.json({ error: "Signalement introuvable." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Mise à jour modération:", error);
    return NextResponse.json({ error: "Impossible de mettre à jour ce signalement." }, { status: 500 });
  }
}
