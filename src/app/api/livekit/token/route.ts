
import { NextResponse } from "next/server";
import { AccessToken, TrackSource } from "livekit-server-sdk";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const room = searchParams.get("room");
    const name = searchParams.get("name");
    const viewerOnly = searchParams.get("viewer") === "1";

    if (!room || !room.startsWith("live-") || !name?.trim()) {
      return NextResponse.json(
        { error: "Paramètres invalides." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    const liveId = room.slice("live-".length);
    const admin = createAdminClient();

    const { data: live, error: liveError } = await admin
      .from("lives")
      .select("id, host_id, status")
      .eq("id", liveId)
      .maybeSingle();

    if (liveError || !live || live.status !== "live") {
      return NextResponse.json(
        { error: "Ce live n'est pas disponible." },
        { status: 404 }
      );
    }

    const isHost = live.host_id === user.id;

    if (!isHost) {
      const now = new Date().toISOString();

      const { data: timeout, error: timeoutError } = await admin
        .from("live_timeouts")
        .select("expires_at")
        .eq("live_id", liveId)
        .eq("user_id", user.id)
        .gt("expires_at", now)
        .maybeSingle();

      if (timeoutError) {
        console.error("Live timeout verification:", timeoutError);
        return NextResponse.json(
          { error: "Impossible de vérifier les autorisations du live." },
          { status: 500 }
        );
      }

      if (timeout) {
        return NextResponse.json(
          {
            error: "Tu as été temporairement retiré de ce live.",
            code: "LIVE_TEMPORARY_TIMEOUT",
            expiresAt: timeout.expires_at,
          },
          { status: 403 }
        );
      }

      // Nettoyage facultatif de l'exclusion expirée.
      await admin
        .from("live_timeouts")
        .delete()
        .eq("live_id", liveId)
        .eq("user_id", user.id)
        .lte("expires_at", now);
    }

    let isAcceptedGuest = false;
    let isModerator = false;

    if (!isHost) {
      const [
        { data: invitation, error: invitationError },
        { data: moderator, error: moderatorError },
      ] = await Promise.all([
        admin
          .from("live_invitations")
          .select("id")
          .eq("live_id", liveId)
          .eq("inviter_id", live.host_id)
          .eq("invitee_id", user.id)
          .eq("invitation_type", "guest")
          .eq("status", "accepted")
          .limit(1)
          .maybeSingle(),

        admin
          .from("live_moderators")
          .select("id")
          .eq("live_id", liveId)
          .eq("host_id", live.host_id)
          .eq("moderator_id", user.id)
          .maybeSingle(),
      ]);

      if (invitationError || moderatorError) {
        console.error("Live role verification:", {
          invitationError,
          moderatorError,
        });

        return NextResponse.json(
          { error: "Impossible de vérifier tes autorisations." },
          { status: 500 }
        );
      }

      isAcceptedGuest = !!invitation;
      isModerator = !!moderator;
    }

    // Un modérateur reste spectateur tant qu'il n'est pas
    // également un invité accepté.
    const canPublish =
      !viewerOnly && (isHost || isAcceptedGuest);

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !livekitUrl) {
      return NextResponse.json(
        { error: "Configuration LiveKit manquante." },
        { status: 500 }
      );
    }

    const token = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: name.trim().slice(0, 80),
      ttl: "2h",
    });

    token.addGrant({
      room,
      roomJoin: true,
      canPublish,
      canSubscribe: true,
      canPublishData: canPublish,
      ...(canPublish
        ? {
            canPublishSources: isHost
              ? [
                  TrackSource.CAMERA,
                  TrackSource.MICROPHONE,
                  TrackSource.SCREEN_SHARE,
                ]
              : [
                  TrackSource.CAMERA,
                  TrackSource.MICROPHONE,
                ],
          }
        : {}),
    });

    const jwt = await token.toJwt();

    return NextResponse.json(
      {
        token: jwt,
        roomName: room,
        isHost: viewerOnly ? false : isHost,
        isModerator: viewerOnly ? false : isModerator,
        isGuest: viewerOnly ? false : isAcceptedGuest,
        canPublish,
        livekitUrl,
        hostId: live.host_id,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("LiveKit token error:", error);
    return NextResponse.json(
      { error: "Impossible de générer le token LiveKit." },
      { status: 500 }
    );
  }
}
