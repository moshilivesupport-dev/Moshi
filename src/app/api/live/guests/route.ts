
import { NextResponse } from "next/server";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  try {
    const liveId = new URL(request.url).searchParams.get("liveId")?.trim();

    if (!liveId) {
      return fail("Identifiant du live manquant.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return fail(access.error, access.status);
    }

    if (!access.canManageGuests) {
      return fail("Accès réservé à l'hôte et aux modérateurs.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus actif.", 409);
    }

    const now = new Date().toISOString();

    const [
      { data: invitations, error: invitationsError },
      { data: moderators, error: moderatorsError },
      { data: timeouts, error: timeoutsError },
    ] = await Promise.all([
      access.admin
        .from("live_invitations")
        .select("id, invitee_id, responded_at")
        .eq("live_id", liveId)
        .eq("inviter_id", access.live.host_id)
        .eq("invitation_type", "guest")
        .eq("status", "accepted")
        .order("responded_at", { ascending: true }),

      access.admin
        .from("live_moderators")
        .select("moderator_id")
        .eq("live_id", liveId)
        .eq("host_id", access.live.host_id),

      access.admin
        .from("live_timeouts")
        .select("user_id")
        .eq("live_id", liveId)
        .gt("expires_at", now),
    ]);

    if (invitationsError) {
      console.error("Chargement des invitations acceptées :", invitationsError);
      return fail("Impossible de charger les invités.", 500);
    }

    if (moderatorsError) {
      console.error("Chargement des modérateurs :", moderatorsError);
      return fail("Impossible de vérifier les rôles.", 500);
    }

    if (timeoutsError) {
      console.error("Chargement des exclusions temporaires :", timeoutsError);
      return fail("Impossible de vérifier les exclusions temporaires.", 500);
    }

    const moderatorIds = new Set(
      (moderators || []).map((item) => item.moderator_id)
    );

    const timeoutIds = new Set(
      (timeouts || []).map((item) => item.user_id)
    );

    const guests = (invitations || []).filter(
      (item) =>
        !moderatorIds.has(item.invitee_id) &&
        !timeoutIds.has(item.invitee_id)
    );

    const guestIds = [
      ...new Set(guests.map((item) => item.invitee_id)),
    ];

    let profiles: Array<{
      id: string;
      username: string | null;
      full_name: string | null;
      avatar_url: string | null;
    }> = [];

    if (guestIds.length > 0) {
      const { data, error: profilesError } = await access.admin
        .from("profiles")
        .select("id, username, full_name, avatar_url")
        .in("id", guestIds);

      if (profilesError) {
        console.error("Chargement des profils invités :", profilesError);
        return fail("Impossible de charger les profils des invités.", 500);
      }

      profiles = data || [];
    }

    return NextResponse.json({
      guests: guests.map((guest) => ({
        invitationId: guest.id,
        userId: guest.invitee_id,
        respondedAt: guest.responded_at,
        profile:
          profiles.find((profile) => profile.id === guest.invitee_id) || null,
      })),
      count: guests.length,
      isHost: access.isHost,
      isModerator: access.isModerator,
    });
  } catch (error) {
    console.error("GET live guests :", error);
    return fail("Erreur serveur lors du chargement des invités.", 500);
  }
}
