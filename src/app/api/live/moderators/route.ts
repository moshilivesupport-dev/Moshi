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

    const { data: moderatorRows, error: moderatorError } =
      await access.admin
        .from("live_moderators")
        .select("moderator_id")
        .eq("live_id", liveId)
        .eq("host_id", access.live.host_id);

    if (moderatorError) {
      console.error("Chargement des identifiants modérateurs :", moderatorError);
      return fail("Impossible de charger les rôles du live.", 500);
    }

    const moderatorIds = (moderatorRows || [])
      .map((item) => item.moderator_id)
      .filter((value): value is string => typeof value === "string");

    const result: {
      isHost: boolean;
      isModerator: boolean;
      currentUserId: string;
      moderatorIds: string[];
      moderators?: Array<{
        id: string;
        moderator_id: string;
        created_at: string;
        profile: {
          id: string;
          username: string | null;
          full_name: string | null;
          avatar_url: string | null;
        } | null;
      }>;
    } = {
      isHost: access.isHost,
      isModerator: access.isModerator,
      currentUserId: access.user.id,
      moderatorIds,
    };

    if (!access.canManageGuests) {
      return NextResponse.json(result);
    }

    const { data: moderators, error } = await access.admin
      .from("live_moderators")
      .select("id, moderator_id, created_at")
      .eq("live_id", liveId)
      .eq("host_id", access.live.host_id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Liste des modérateurs :", error);
      return fail("Impossible de charger les modérateurs.", 500);
    }

    const ids = (moderators || []).map((item) => item.moderator_id);

    let profiles: Array<{
      id: string;
      username: string | null;
      full_name: string | null;
      avatar_url: string | null;
    }> = [];

    if (ids.length > 0) {
      const { data, error: profileError } = await access.admin
        .from("profiles")
        .select("id, username, full_name, avatar_url")
        .in("id", ids);

      if (profileError) {
        console.error("Profils des modérateurs :", profileError);
        return fail("Impossible de charger les profils.", 500);
      }

      profiles = data || [];
    }

    result.moderators = (moderators || []).map((item) => ({
      ...item,
      profile:
        profiles.find((profile) => profile.id === item.moderator_id) || null,
    }));

    return NextResponse.json(result);
  } catch (error) {
    console.error("GET live moderators :", error);
    return fail("Erreur serveur.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const liveId = body?.liveId;
    const moderatorId = body?.moderatorId;

    if (
      typeof liveId !== "string" ||
      typeof moderatorId !== "string" ||
      !liveId ||
      !moderatorId
    ) {
      return fail("Informations invalides.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return fail(access.error, access.status);
    }

    if (!access.isHost) {
      return fail("Seul l'hôte peut nommer un modérateur.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus actif.", 409);
    }

    if (moderatorId === access.user.id) {
      return fail("L'hôte ne peut pas se nommer lui-même.");
    }

    const { data: target, error: targetError } = await access.admin
      .from("profiles")
      .select("id")
      .eq("id", moderatorId)
      .maybeSingle();

    if (targetError || !target) {
      return fail("Utilisateur Moshi introuvable.", 404);
    }

    const { data: existing, error: existingError } = await access.admin
      .from("live_moderators")
      .select("id")
      .eq("live_id", liveId)
      .eq("moderator_id", moderatorId)
      .maybeSingle();

    if (existingError) {
      console.error("Vérification du modérateur :", existingError);
      return fail("Impossible de vérifier ce rôle.", 500);
    }

    if (existing) {
      return fail("Cet utilisateur est déjà modérateur.", 409);
    }

    const { data: moderator, error } = await access.admin
      .from("live_moderators")
      .insert({
        live_id: liveId,
        host_id: access.user.id,
        moderator_id: moderatorId,
      })
      .select("id, live_id, moderator_id, created_at")
      .single();

    if (error || !moderator) {
      console.error("Nomination modérateur :", error);
      return fail("Impossible de nommer ce modérateur.", 500);
    }

    return NextResponse.json(
      { success: true, moderator },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST live moderators :", error);
    return fail("Erreur serveur.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const liveId = body?.liveId;
    const moderatorId = body?.moderatorId;

    if (
      typeof liveId !== "string" ||
      typeof moderatorId !== "string" ||
      !liveId ||
      !moderatorId
    ) {
      return fail("Informations invalides.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return fail(access.error, access.status);
    }

    if (!access.isHost) {
      return fail("Seul l'hôte peut retirer un modérateur.", 403);
    }

    const { data: removed, error } = await access.admin
      .from("live_moderators")
      .delete()
      .eq("live_id", liveId)
      .eq("host_id", access.user.id)
      .eq("moderator_id", moderatorId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Retrait modérateur :", error);
      return fail("Impossible de retirer ce modérateur.", 500);
    }

    if (!removed) {
      return fail("Modérateur introuvable.", 404);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE live moderators :", error);
    return fail("Erreur serveur.", 500);
  }
}