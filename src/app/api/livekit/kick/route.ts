
import { NextResponse } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const liveId = body?.live_id;
    const guestId = body?.guest_id;

    if (
      typeof liveId !== "string" ||
      typeof guestId !== "string" ||
      !liveId ||
      !guestId
    ) {
      return NextResponse.json(
        { error: "Paramètres invalides." },
        { status: 400 }
      );
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status }
      );
    }

    if (!access.canManageGuests || access.live.status !== "live") {
      return NextResponse.json(
        { error: "Tu n'es pas autorisé à gérer les invités de ce live." },
        { status: 403 }
      );
    }

    if (guestId === access.live.host_id || guestId === access.user.id) {
      return NextResponse.json(
        { error: "Cette personne ne peut pas être retirée." },
        { status: 403 }
      );
    }

    const { data: targetModerator, error: moderatorError } =
      await access.admin
        .from("live_moderators")
        .select("id")
        .eq("live_id", liveId)
        .eq("host_id", access.live.host_id)
        .eq("moderator_id", guestId)
        .maybeSingle();

    if (moderatorError) {
      console.error("Target moderator lookup:", moderatorError);
      return NextResponse.json(
        { error: "Impossible de vérifier le rôle de cette personne." },
        { status: 500 }
      );
    }

    if (targetModerator && !access.isHost) {
      return NextResponse.json(
        { error: "Un modérateur ne peut pas retirer un autre modérateur." },
        { status: 403 }
      );
    }

    const { data: invitation, error: invitationError } = await access.admin
      .from("live_invitations")
      .select("id")
      .eq("live_id", liveId)
      .eq("inviter_id", access.live.host_id)
      .eq("invitee_id", guestId)
      .eq("invitation_type", "guest")
      .eq("status", "accepted")
      .maybeSingle();

    if (invitationError) {
      console.error("Guest invitation lookup:", invitationError);
      return NextResponse.json(
        { error: "Impossible de vérifier cet invité." },
        { status: 500 }
      );
    }

    if (!invitation) {
      return NextResponse.json(
        { error: "Cette personne n'est pas un invité accepté de ce live." },
        { status: 404 }
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    const { error: timeoutError } = await access.admin
      .from("live_timeouts")
      .upsert(
        {
          live_id: liveId,
          user_id: guestId,
          created_by: access.user.id,
          reason: "Retrait temporaire du live",
          created_at: now.toISOString(),
          expires_at: expiresAt.toISOString(),
        },
        { onConflict: "live_id,user_id" }
      );

    if (timeoutError) {
      console.error("Create live timeout:", timeoutError);
      return NextResponse.json(
        { error: "Impossible d'enregistrer l'exclusion temporaire." },
        { status: 500 }
      );
    }

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !livekitUrl) {
      return NextResponse.json(
        {
          error: "Configuration LiveKit manquante.",
          timeoutCreated: true,
          expiresAt: expiresAt.toISOString(),
        },
        { status: 503 }
      );
    }

    const roomService = new RoomServiceClient(
      livekitUrl,
      apiKey,
      apiSecret
    );

    try {
      await roomService.removeParticipant(`live-${liveId}`, guestId);
    } catch (kickError) {
      console.error("LiveKit remove participant:", kickError);

      return NextResponse.json(
        {
          error: "L'exclusion est enregistrée, mais LiveKit n'a pas confirmé la déconnexion.",
          timeoutCreated: true,
          expiresAt: expiresAt.toISOString(),
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      disconnected: true,
      timeoutMinutes: 30,
      expiresAt: expiresAt.toISOString(),
      message: "La personne a été retirée pour 30 minutes.",
    });
  } catch (error) {
    console.error("LiveKit kick error:", error);
    return NextResponse.json(
      { error: "Erreur lors du retrait de l'invité." },
      { status: 500 }
    );
  }
}
