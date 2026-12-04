import { NextResponse } from "next/server";
import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    let user: User | null = null;
    const authorization = request.headers.get("authorization") || "";
    const bearer = authorization.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim();

    if (bearer) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !anonKey) {
        return NextResponse.json({ error: "Service d'authentification indisponible." }, { status: 500 });
      }
      const verifier = createSupabaseClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await verifier.auth.getUser(bearer);
      if (error || !data.user) {
        return NextResponse.json({ error: "Session invalide. Reconnecte-toi." }, { status: 401 });
      }
      user = data.user;
    } else {
      const client = await createServerClient();
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) {
        return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
      }
      user = data.user;
    }

    const body = await request.json();
    const commentId = typeof body.commentId === "string" ? body.commentId : "";
    const action = typeof body.action === "string" ? body.action : "";
    if (!commentId) return NextResponse.json({ error: "Commentaire invalide." }, { status: 400 });

    const admin = createAdminClient();
    const { data: comment, error: commentError } = await admin
      .from("video_comments")
      .select("id,user_id,video_id")
      .eq("id", commentId)
      .maybeSingle();
    if (commentError) throw commentError;
    if (!comment) return NextResponse.json({ error: "Commentaire introuvable." }, { status: 404 });

    const { data: video, error: videoError } = await admin
      .from("videos")
      .select("user_id")
      .eq("id", comment.video_id)
      .maybeSingle();
    if (videoError) throw videoError;
    if (!video) return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });

    if (action === "report") {
      const allowed = ["spam", "harassment", "hate", "nudity", "violence", "other"];
      const reason = allowed.includes(body.reason) ? body.reason : "other";
      const { error } = await admin.from("video_comment_reports").insert({
        comment_id: commentId,
        reporter_id: user.id,
        reason,
      });
      if (error && error.code !== "23505") throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "pin") {
      if (video.user_id !== user.id) {
        return NextResponse.json({ error: "Seul le créateur peut épingler un commentaire." }, { status: 403 });
      }
      const { error } = await admin
        .from("video_comments")
        .update({ is_pinned: body.pinned === true })
        .eq("id", commentId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    if (action === "delete") {
      if (video.user_id !== user.id && comment.user_id !== user.id) {
        return NextResponse.json({ error: "Tu ne peux pas supprimer ce commentaire." }, { status: 403 });
      }
      const { error } = await admin.from("video_comments").delete().eq("id", commentId);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  } catch (error) {
    console.error("Modération commentaire:", error);
    return NextResponse.json({ error: "Impossible de traiter cette action." }, { status: 500 });
  }
}
