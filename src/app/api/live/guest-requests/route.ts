
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;
  return user;
}

// Envoyer une demande pour rejoindre le live.
export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return fail("Connexion requise.", 401);

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const liveId = body?.liveId?.trim();

    if (!liveId) return fail("Identifiant du live manquant.");

    const access = await getLiveAccess(liveId);
    if (!access.ok) return fail(access.error, access.status);

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 404);
    }

    if (access.live.host_id === user.id) {
      return fail("L'hôte ne peut pas demander à rejoindre son propre live.");
    }

    const { data: timeout, error: timeoutError } = await access.admin
      .from("live_timeouts")
      .select("expires_at")
      .eq("live_id", liveId)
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
      .eq("live_id", liveId)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingError) {
      console.error("Recherche demande existante :", existingError);
      return fail("Impossible de vérifier ta demande.", 500);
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
        live_id: liveId,
        user_id: user.id,
        status: "pending",
      })
      .select("id, live_id, user_id, status, created_at")
      .single();

    if (insertError || !created) {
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

    if (!liveId) return fail("Identifiant du live manquant.");

    const access = await getLiveAccess(liveId);
    if (!access.ok) return fail(access.error, access.status);

    if (!access.canManageGuests) {
      return fail("Accès réservé à l'hôte et aux modérateurs.", 403);
    }

    const { data: requests, error } = await access.admin
      .from("live_guest_requests")
      .select("id, live_id, user_id, status, created_at")
      .eq("live_id", liveId)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Liste demandes invités :", error);
      return fail("Impossible de charger les demandes.", 500);
    }

    const ids = [...new Set((requests || []).map((item) => item.user_id))];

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
    });
  } catch (error) {
    console.error("GET guest requests :", error);
    return fail("Erreur interne lors du chargement des demandes.", 500);
  }
}

// Accepter ou refuser une demande.
export async function PATCH(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return fail("Connexion requise.", 401);

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const requestId = body?.requestId?.trim();
    const action = body?.action;

    if (!requestId || !["accept", "decline"].includes(action || "")) {
      return fail("Demande ou action invalide.");
    }

    const admin = createAdminClient();

    const { data: guestRequest, error: requestError } = await admin
      .from("live_guest_requests")
      .select("id, live_id, user_id, status")
      .eq("id", requestId)
      .maybeSingle();

    if (requestError || !guestRequest) {
      return fail("Demande introuvable.", 404);
    }

    const access = await getLiveAccess(guestRequest.live_id);
    if (!access.ok) return fail(access.error, access.status);

    if (!access.canManageGuests) {
      return fail("Tu n'es pas autorisé à traiter cette demande.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 409);
    }

    if (guestRequest.status !== "pending") {
      return fail("Cette demande a déjà été traitée.", 409);
    }

    const nextStatus = action === "accept" ? "accepted" : "rejected";

    if (action === "accept") {
      const { data: existingInvitation, error: lookupError } = await admin
        .from("live_invitations")
        .select("id, status")
        .eq("live_id", guestRequest.live_id)
        .eq("inviter_id", access.live.host_id)
        .eq("invitee_id", guestRequest.user_id)
        .eq("invitation_type", "guest")
        .in("status", ["pending", "accepted"])
        .limit(1)
        .maybeSingle();

      if (lookupError) {
        console.error("Recherche invitation existante :", lookupError);
        return fail("Impossible de vérifier l'invitation.", 500);
      }

      if (!existingInvitation) {
        const { error: invitationError } = await admin
          .from("live_invitations")
          .insert({
            live_id: guestRequest.live_id,
            inviter_id: access.live.host_id,
            invitee_id: guestRequest.user_id,
            invitation_type: "guest",
            status: "pending",
          });

        if (invitationError) {
          console.error("Création invitation invité :", invitationError);
          return fail("Impossible de créer l'invitation.", 500);
        }
      }
    }

    const { data: updated, error: updateError } = await admin
      .from("live_guest_requests")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("id, status")
      .maybeSingle();

    if (updateError || !updated) {
      console.error("Mise à jour demande invité :", updateError);
      return fail("La demande n'a pas pu être finalisée.", 409);
    }

    return NextResponse.json({
      success: true,
      status: nextStatus,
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
