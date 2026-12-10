
import { NextResponse } from "next/server";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);

    const liveId = body?.live_id;
    const inviteeId = body?.invitee_id;
    const invitationType = body?.invitation_type ?? "guest";

    if (
      typeof liveId !== "string" ||
      typeof inviteeId !== "string" ||
      !liveId ||
      !inviteeId
    ) {
      return NextResponse.json(
        { error: "Informations d'invitation invalides." },
        { status: 400 }
      );
    }

    if (!["guest", "match"].includes(invitationType)) {
      return NextResponse.json(
        { error: "Type d'invitation invalide." },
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

    const canonicalLiveId = access.live.id;

    if (access.live.status !== "live") {
      return NextResponse.json(
        { error: "Ce live n'est plus disponible." },
        { status: 404 }
      );
    }

    if (!access.canManageGuests) {
      return NextResponse.json(
        { error: "Seul l'hôte ou un modérateur peut inviter un participant." },
        { status: 403 }
      );
    }

    if (invitationType === "match" && !access.isHost) {
      return NextResponse.json(
        { error: "Seul l'hôte peut envoyer une invitation Match." },
        { status: 403 }
      );
    }

    if (inviteeId === access.user.id || inviteeId === access.live.host_id) {
      return NextResponse.json(
        { error: "Cette invitation n'est pas autorisée." },
        { status: 400 }
      );
    }

    const { data: inviteeSettings, error: inviteeSettingsError } = await access.admin
      .from("user_settings")
      .select("settings")
      .eq("user_id", inviteeId)
      .maybeSingle();

    if (inviteeSettingsError) {
      console.error("Vérification des préférences d'invitation impossible :", {
        code: inviteeSettingsError.code,
        message: inviteeSettingsError.message,
        details: inviteeSettingsError.details,
        hint: inviteeSettingsError.hint,
        inviteeId,
      });
      return NextResponse.json(
        {
          error: "Impossible de vérifier les préférences de confidentialité.",
          code: "INVITEE_PRIVACY_LOOKUP_FAILED",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rawInvitePermission = inviteeSettings?.settings?.liveInvitePermission;
    const invitePermission =
      rawInvitePermission === "everyone" ||
      rawInvitePermission === "followers" ||
      rawInvitePermission === "nobody"
        ? rawInvitePermission
        : "everyone";
    if (invitePermission === "nobody") {
      return NextResponse.json({ error: "Cet utilisateur n’accepte pas les invitations à rejoindre un live." }, { status: 403 });
    }
    if (invitePermission === "followers") {
      const { data: followsHost, error: followError } = await access.admin
        .from("follows")
        .select("follower_id")
        .eq("follower_id", inviteeId)
        .eq("following_id", access.live.host_id)
        .maybeSingle();
      if (followError) {
        console.error("Vérification abonnement invitation :", followError);
        return NextResponse.json({ error: "Impossible de vérifier les abonnements." }, { status: 500 });
      }
      if (!followsHost) {
        return NextResponse.json({ error: "Seuls les abonnés de cet hôte peuvent recevoir ses invitations." }, { status: 403 });
      }
    }

    const { data: target, error: targetError } = await access.admin
      .from("profiles")
      .select("id")
      .eq("id", inviteeId)
      .maybeSingle();

    if (targetError || !target) {
      return NextResponse.json(
        { error: "Utilisateur Moshi introuvable." },
        { status: 404 }
      );
    }

    const { data: timeout } = await access.admin
      .from("live_timeouts")
      .select("expires_at")
      .eq("live_id", canonicalLiveId)
      .eq("user_id", inviteeId)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (timeout) {
      return NextResponse.json(
        { error: "Cet utilisateur est temporairement exclu de ce live." },
        { status: 409 }
      );
    }

    const { data: existing, error: existingError } = await access.admin
      .from("live_invitations")
      .select("id, status")
      .eq("live_id", canonicalLiveId)
      .eq("invitee_id", inviteeId)
      .eq("invitation_type", invitationType)
      .in("status", ["pending", "accepted"])
      .maybeSingle();

    if (existingError) {
      console.error("Invitation lookup:", existingError);
      return NextResponse.json(
        { error: "Impossible de vérifier les invitations existantes." },
        { status: 500 }
      );
    }

    if (existing) {
      return NextResponse.json(
        { error: "Cet utilisateur possède déjà une invitation active." },
        { status: 409 }
      );
    }

    // L'hôte reste l'inviter_id pour préserver les contrôles
    // existants et la validation de l'acceptation côté serveur.
    const { data: invitation, error: insertError } = await access.admin
      .from("live_invitations")
      .insert({
        live_id: canonicalLiveId,
        inviter_id: access.live.host_id,
        invitee_id: inviteeId,
        invitation_type: invitationType,
        status: "pending",
      })
      .select()
      .single();

    if (insertError || !invitation) {
      console.error("Invitation creation failed:", {
        code: insertError?.code,
        message: insertError?.message,
        details: insertError?.details,
        hint: insertError?.hint,
        liveId: canonicalLiveId,
        inviterId: access.live.host_id,
        inviteeId,
        invitationType,
      });
      return NextResponse.json(
        { error: "Impossible d'envoyer l'invitation.", code: "LIVE_INVITATION_INSERT_FAILED" },
        { status: 500 }
      );
    }

    return NextResponse.json({ invitation }, { status: 201 });
  } catch (error) {
    console.error("Invitation API error:", error);
    return NextResponse.json(
      { error: "Une erreur est survenue." },
      { status: 500 }
    );
  }
}
