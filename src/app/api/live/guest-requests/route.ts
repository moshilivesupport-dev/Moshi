
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RequestBody = {
  liveId?: string;
  requestId?: string;
  action?: "accept" | "decline";
};

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// Envoyer une demande pour rejoindre le live.
export async function POST(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return fail("Connexion requise.", 401);
    }

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const liveId = body?.liveId?.trim();

    if (!liveId) {
      return fail("Identifiant du live manquant.");
    }

    const access = await getLiveAccess(liveId);

    if (!access.ok) {
      return fail(access.error, access.status);
    }

    // getLiveAccess accepte aussi "live-<uuid>" et normalise l'identifiant.
    // Toutes les requêtes suivantes doivent utiliser l'UUID canonique renvoyé
    // par la ligne lives, sinon Postgres reçoit une valeur UUID invalide.
    const canonicalLiveId = access.live.id;

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 404);
    }

    if (access.live.host_id === user.id) {
      return fail("L'hôte ne peut pas demander à rejoindre son propre live.");
    }

    if (access.isModerator) {
      return fail("Tu es déjà modérateur de ce live.", 409);
    }

    const { data: timeout, error: timeoutError } = await access.admin
      .from("live_timeouts")
      .select("expires_at")
      .eq("live_id", canonicalLiveId)
      .eq("user_id", user.id)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (timeoutError) {
      console.error("Vérification exclusion temporaire :", timeoutError);
      return fail("Impossible de vérifier tes autorisations.", 500);
    }

    if (timeout) {
      return fail(
        `Tu ne peux pas rejoindre ce live avant ${new Date(
          timeout.expires_at
        ).toLocaleTimeString("fr-FR")}.`,
        403
      );
    }

    const { data: existing, error: existingError } = await access.admin
      .from("live_guest_requests")
      .select("id, status, created_at")
      .eq("live_id", canonicalLiveId)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingError) {
      console.error("Recherche demande existante :", {
        code: existingError.code,
        message: existingError.message,
        details: existingError.details,
        hint: existingError.hint,
        liveId: canonicalLiveId,
        userId: user.id,
      });
      return fail("Impossible de vérifier ta demande pour ce direct. Réessaie dans un instant.", 500);
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        request: existing,
        alreadyPending: true,
      });
    }

    const { data: created, error: insertError } = await access.admin
      .from("live_guest_requests")
      .insert({
        live_id: canonicalLiveId,
        user_id: user.id,
        status: "pending",
      })
      .select("id, live_id, user_id, status, created_at")
      .single();

    if (insertError || !created) {
      // Une autre demande a pu être créée simultanément.
      if (insertError?.code === "23505") {
        const { data: pendingRequest } = await access.admin
          .from("live_guest_requests")
          .select("id, status, created_at")
          .eq("live_id", liveId)
          .eq("user_id", user.id)
          .eq("status", "pending")
          .maybeSingle();

        if (pendingRequest) {
          return NextResponse.json({
            success: true,
            request: pendingRequest,
            alreadyPending: true,
          });
        }
      }

      console.error("Création demande invité :", insertError);
      return fail("Impossible d'envoyer la demande.", 500);
    }

    return NextResponse.json(
      { success: true, request: created },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST guest request :", error);
    return fail("Erreur interne lors de l'envoi de la demande.", 500);
  }
}

// Lister les demandes pour l'hôte et ses modérateurs.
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

    const canonicalLiveId = access.live.id;

    if (!access.canManageGuests) {
      return fail("Accès réservé à l'hôte et aux modérateurs.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus actif.", 409);
    }

    const { data: requests, error } = await access.admin
      .from("live_guest_requests")
      .select("id, live_id, user_id, status, created_at")
      .eq("live_id", canonicalLiveId)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Liste demandes invités :", error);
      return fail("Impossible de charger les demandes.", 500);
    }

    const ids = [
      ...new Set((requests || []).map((item) => item.user_id)),
    ];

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
        console.error("Profils demandes invités :", profileError);
        return fail("Impossible de charger les profils.", 500);
      }

      profiles = data || [];
    }

    return NextResponse.json({
      requests: (requests || []).map((item) => ({
        ...item,
        profile:
          profiles.find((profile) => profile.id === item.user_id) || null,
      })),
      isHost: access.isHost,
      isModerator: access.isModerator,
    });
  } catch (error) {
    console.error("GET guest requests :", error);
    return fail("Erreur interne lors du chargement des demandes.", 500);
  }
}

// Accepter ou refuser une demande via la fonction SQL sécurisée.
export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return fail("Connexion requise.", 401);
    }

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const requestId = body?.requestId?.trim();
    const action = body?.action;

    if (!requestId || !["accept", "decline"].includes(action || "")) {
      return fail("Demande ou action invalide.");
    }

    // Lecture de la demande pour retrouver le live et vérifier le rôle.
    const { data: guestRequest, error: requestError } = await supabase
      .from("live_guest_requests")
      .select("id, live_id, user_id, status")
      .eq("id", requestId)
      .maybeSingle();

    if (requestError || !guestRequest) {
      return fail("Demande introuvable.", 404);
    }

    const access = await getLiveAccess(guestRequest.live_id);

    if (!access.ok) {
      return fail(access.error, access.status);
    }

    if (!access.canManageGuests) {
      return fail("Tu n'es pas autorisé à traiter cette demande.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 409);
    }

    if (guestRequest.status !== "pending") {
      return fail("Cette demande a déjà été traitée.", 409);
    }

    // La fonction SQL vérifie à nouveau le rôle, le statut du live,
    // l'état de la demande et l'exclusion temporaire.
    const { data, error } = await supabase.rpc(
      "review_live_guest_request",
      {
        p_request_id: requestId,
        p_decision: action === "accept" ? "accepted" : "rejected",
      }
    );

    if (error) {
      console.error("Traitement SQL de la demande invité :", error);

      const message = error.message || "";

      if (
        error.code === "42501" ||
        message.includes("live_staff_required")
      ) {
        return fail("Tu n'es pas autorisé à traiter cette demande.", 403);
      }

      if (
        message.includes("request_already_processed") ||
        message.includes("request_not_found")
      ) {
        return fail("Cette demande a déjà été traitée ou n'existe plus.", 409);
      }

      if (message.includes("user_temporarily_removed")) {
        return fail(
          "Cette personne est temporairement exclue de ce live.",
          403
        );
      }

      if (message.includes("live_not_active")) {
        return fail("Ce live n'est plus actif.", 409);
      }

      return fail("Impossible de finaliser cette demande.", 500);
    }

    return NextResponse.json({
      success: true,
      status: action === "accept" ? "accepted" : "rejected",
      result: data,
      message:
        action === "accept"
          ? "Demande acceptée. Une invitation a été créée."
          : "Demande refusée.",
    });
  } catch (error) {
    console.error("PATCH guest requests :", error);
    return fail("Erreur interne lors du traitement de la demande.", 500);
  }
}
