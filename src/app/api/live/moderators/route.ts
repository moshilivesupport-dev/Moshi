
import { NextResponse } from "next/server";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const liveId = searchParams.get("liveId");

    if (!liveId) return error("Identifiant du live manquant.");

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return error(access.error, access.status);
    }

    const { admin, live, isHost, isModerator, user } = access;

    if (!isHost && !isModerator) {
      return error("Accès refusé.", 403);
    }

    const { data: moderators, error: queryError } = await admin
      .from("live_moderators")
      .select("id, moderator_id, created_at")
      .eq("live_id", liveId)
      .eq("host_id", live.host_id)
      .order("created_at", { ascending: true });

    if (queryError) {
      console.error(queryError);
      return error("Impossible de charger les modérateurs.", 500);
    }

    const ids = (moderators || []).map((item) => item.moderator_id);

    let profiles: Array<{
      id: string;
      username: string | null;
      full_name: string | null;
      avatar_url: string | null;
    }> = [];

    if (ids.length) {
      const { data, error: profileError } = await admin
        .from("profiles")
        .select("id, username, full_name, avatar_url")
        .in("id", ids);

      if (profileError) {
        return error("Impossible de charger les profils.", 500);
      }

      profiles = data || [];
    }

    return NextResponse.json({
      isHost,
      isModerator,
      currentUserId: user.id,
      moderators: (moderators || []).map((item) => ({
        ...item,
        profile:
          profiles.find((p) => p.id === item.moderator_id) || null,
      })),
    });
  } catch (e) {
    console.error("GET live moderators:", e);
    return error("Erreur serveur.", 500);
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
      return error("Informations invalides.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return error(access.error, access.status);
    }

    if (!access.isHost) {
      return error("Seul l'hôte peut nommer un modérateur.", 403);
    }

    if (access.live.status !== "live") {
      return error("Ce live n'est plus actif.", 409);
    }

    if (moderatorId === access.user.id) {
      return error("L'hôte ne peut pas se nommer lui-même.");
    }

    const { data: target, error: targetError } = await access.admin
      .from("profiles")
      .select("id")
      .eq("id", moderatorId)
      .maybeSingle();

    if (targetError || !target) {
      return error("Utilisateur Moshi introuvable.", 404);
    }

    const { data: existing } = await access.admin
      .from("live_moderators")
      .select("id")
      .eq("live_id", liveId)
      .eq("moderator_id", moderatorId)
      .maybeSingle();

    if (existing) {
      return error("Cet utilisateur est déjà modérateur.", 409);
    }

    const { data: moderator, error: insertError } = await access.admin
      .from("live_moderators")
      .insert({
        live_id: liveId,
        host_id: access.user.id,
        moderator_id: moderatorId,
      })
      .select("id, live_id, moderator_id, created_at")
      .single();

    if (insertError || !moderator) {
      console.error("Nomination modérateur:", insertError);
      return error("Impossible de nommer ce modérateur.", 500);
    }

    return NextResponse.json({
      success: true,
      moderator,
    }, { status: 201 });
  } catch (e) {
    console.error("POST live moderators:", e);
    return error("Erreur serveur.", 500);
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
      return error("Informations invalides.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return error(access.error, access.status);
    }

    if (!access.isHost) {
      return error("Seul l'hôte peut retirer un modérateur.", 403);
    }

    const { data: removed, error: deleteError } = await access.admin
      .from("live_moderators")
      .delete()
      .eq("live_id", liveId)
      .eq("host_id", access.user.id)
      .eq("moderator_id", moderatorId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.error("Retrait modérateur:", deleteError);
      return error("Impossible de retirer ce modérateur.", 500);
    }

    if (!removed) {
      return error("Modérateur introuvable.", 404);
    }

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("DELETE live moderators:", e);
    return error("Erreur serveur.", 500);
  }
}
