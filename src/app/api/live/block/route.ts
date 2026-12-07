import { NextResponse } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Bloquer / débloquer un spectateur (hôte uniquement).
 * Réutilise la table live_timeouts : /api/livekit/token refuse déjà de délivrer un jeton
 * tant que l'exclusion n'est pas expirée. Le blocage dure 24 h (donc toute la durée du live).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const liveId = body?.live_id;
    const userId = body?.user_id;
    const action = body?.action === "unblock" ? "unblock" : "block";

    if (typeof liveId !== "string" || typeof userId !== "string" || !liveId || !userId) {
      return NextResponse.json({ error: "Paramètres invalides." }, { status: 400 });
    }

    const access = await getLiveAccess(liveId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    if (!access.isHost) {
      return NextResponse.json({ error: "Seul l'hôte peut bloquer un spectateur." }, { status: 403 });
    }
    if (userId === access.live.host_id) {
      return NextResponse.json({ error: "L'hôte ne peut pas être bloqué." }, { status: 403 });
    }

    if (action === "unblock") {
      const { error } = await access.admin
        .from("live_timeouts")
        .delete()
        .eq("live_id", liveId)
        .eq("user_id", userId);
      if (error) {
        console.error("Débloquer un spectateur :", error);
        return NextResponse.json({ error: "Impossible de débloquer ce spectateur." }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    const now = new Date();
    const { error: timeoutError } = await access.admin.from("live_timeouts").upsert(
      {
        live_id: liveId,
        user_id: userId,
        created_by: access.user.id,
        reason: "Bloqué par l'hôte",
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      },
      { onConflict: "live_id,user_id" }
    );
    if (timeoutError) {
      console.error("Bloquer un spectateur :", timeoutError);
      return NextResponse.json({ error: "Impossible de bloquer ce spectateur." }, { status: 500 });
    }

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
    if (!apiKey || !apiSecret || !livekitUrl) {
      return NextResponse.json({ success: true, disconnected: false });
    }

    try {
      await new RoomServiceClient(livekitUrl, apiKey, apiSecret).removeParticipant(`live-${liveId}`, userId);
    } catch (kickError) {
      // Le spectateur n'est peut-être plus connecté : le blocage reste enregistré.
      console.error("LiveKit removeParticipant :", kickError);
      return NextResponse.json({ success: true, disconnected: false });
    }

    return NextResponse.json({ success: true, disconnected: true });
  } catch (error) {
    console.error("Blocage live :", error);
    return NextResponse.json({ error: "Erreur lors du blocage." }, { status: 500 });
  }
}
