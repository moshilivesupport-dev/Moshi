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

    if (liveError) {
      console.error("LiveKit live status lookup failed:", {
        liveId,
        code: liveError.code,
        message: liveError.message,
        details: liveError.details,
        hint: liveError.hint,
      });
      return NextResponse.json(
        {
          error: "Impossible de vérifier l'état de ce live.",
          code: "LIVE_STATUS_CHECK_FAILED",
        },
        {
          status: 503,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    if (!live) {
      return NextResponse.json(
        { error: "Ce live n'existe pas ou n'est plus accessible.", code: "LIVE_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Normaliser le statut avant comparaison pour éviter un refus dû
    // à une casse ou à des espaces inattendus. Le contrat SQL crée
    // les nouvelles sessions avec status = 'live'.
    const liveStatus = typeof live.status === "string"
      ? live.status.trim().toLowerCase()
      : "";

    if (liveStatus !== "live") {
      console.info("LiveKit join refused: live is not active", {
        liveId,
        status: live.status,
      });
      return NextResponse.json(
        { error: "Ce live n'est pas actif.", code: "LIVE_NOT_ACTIVE" },
        { status: 409 }
      );
    }

    const isHost = live.host_id === user.id;
    const now = new Date().toISOString();

    // Vérifier les exclusions temporaires avant de générer le token.
    if (!isHost) {
      const { data: timeout, error: timeoutError } = await admin
        .from("live_timeouts")
        .select("expires_at")
        .eq("live_id", liveId)
        .eq("user_id", user.id)
        .gt("expires_at", now)
        .maybeSingle();

      if (timeoutError) {
        console.error(
          "Live timeout verification:",
          timeoutError
        );

        return NextResponse.json(
          {
            error: "Impossible de vérifier les autorisations du live.",
          },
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

      // Supprimer une exclusion arrivée à expiration.
      await admin
        .from("live_timeouts")
        .delete()
        .eq("live_id", liveId)
        .eq("user_id", user.id)
        .lte("expires_at", now);
    }

    // Charger tous les modérateurs pour que chaque participant
    // puisse afficher les badges correspondant aux vrais rôles.
    const { data: moderatorRows, error: moderatorsError } =
      await admin
        .from("live_moderators")
        .select("moderator_id")
        .eq("live_id", liveId)
        .eq("host_id", live.host_id);

    if (moderatorsError) {
      console.error(
        "Live moderators lookup:",
        moderatorsError
      );

      return NextResponse.json(
        { error: "Impossible de vérifier les modérateurs." },
        { status: 500 }
      );
    }

    const moderatorIds = [
      ...new Set(
        (moderatorRows || [])
          .map((item) => item.moderator_id)
          .filter(
            (id): id is string =>
              typeof id === "string" && id.length > 0
          )
      ),
    ];

    const isModerator =
      !isHost && moderatorIds.includes(user.id);

    // Vérifier si l'utilisateur possède une invitation guest acceptée.
    let isAcceptedGuest = false;

    if (!isHost) {
      const { data: invitation, error: invitationError } =
        await admin
          .from("live_invitations")
          .select("id")
          .eq("live_id", liveId)
          .eq("inviter_id", live.host_id)
          .eq("invitee_id", user.id)
          .eq("invitation_type", "guest")
          .eq("status", "accepted")
          .limit(1)
          .maybeSingle();

      if (invitationError) {
        console.error(
          "Live guest invitation lookup:",
          invitationError
        );

        return NextResponse.json(
          {
            error: "Impossible de vérifier ton invitation.",
          },
          { status: 500 }
        );
      }

      isAcceptedGuest = !!invitation;
    }

    // Un modérateur reste spectateur tant qu'il n'a pas
    // également accepté une invitation guest.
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
        moderatorIds,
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