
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

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) return fail("Connexion requise.", 401);

    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const liveId = body?.liveId?.trim();

    if (!liveId) return fail("Identifiant du live manquant.");

    const { data: live, error } = await supabase
      .from("lives")
      .select("id, host_id, status")
      .eq("id", liveId)
      .maybeSingle();

    if (error) {
      console.error("Guest request live lookup:", error);
      return fail("Impossible de vérifier ce live.", 500);
    }

    if (!live || live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 404);
    }

    if (live.host_id === user.id) {
      return fail("L'hôte ne peut pas demander à rejoindre son propre live.");
    }

    const { data: timeout } = await supabase
      .from("live_timeouts")
      .select("expires_at")
      .eq("live_id", liveId)
      .eq("user_id", user.id)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (timeout) {
      return fail(
        `Tu ne peux pas rejoindre ce live avant ${new Date(timeout.expires_at).toLocaleTimeString("fr-FR")}.`,
        403
      );
    }

    const { data: existing, error: existingError } = await supabase
      .from("live_guest_requests")
      .select("id, status")
      .eq("live_id", liveId)
      .eq("requester_id", user.id)
      .eq("status", "pending")
      .maybeSingle();

    if (existingError) {
      console.error("Guest request lookup:", existingError);
      return fail("Impossible de vérifier votre demande.", 500);
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        request: existing,
        alreadyPending: true,
      });
    }

    const { data: created, error: insertError } = await supabase
      .from("live_guest_requests")
      .insert({
        live_id: liveId,
        host_id: live.host_id,
        requester_id: user.id,
        status: "pending",
      })
      .select("id, live_id, status, created_at")
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return NextResponse.json({ success: true, alreadyPending: true });
      }

      console.error("Guest request insert:", insertError);
      return fail("Impossible d'envoyer la demande.", 500);
    }

    return NextResponse.json({ success: true, request: created });
  } catch (error) {
    console.error("POST guest request:", error);
    return fail("Erreur interne lors de l'envoi de la demande.", 500);
  }
}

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
      .select("id, live_id, requester_id, status, created_at")
      .eq("live_id", liveId)
      .eq("host_id", access.live.host_id)
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Guest requests list:", error);
      return fail("Impossible de charger les demandes.", 500);
    }

    const ids = [...new Set((requests || []).map((item) => item.requester_id))];

    let profiles: Array<{
      id: string;
      username: string | null;
      full_name: string | null;
      avatar_url: string | null;
    }> = [];

    if (ids.length) {
      const { data, error: profileError } = await access.admin
        .from("profiles")
        .select("id, username, full_name, avatar_url")
        .in("id", ids);

      if (profileError) {
        console.error("Guest request profiles:", profileError);
        return fail("Impossible de charger les profils.", 500);
      }

      profiles = data || [];
    }

    return NextResponse.json({
      requests: (requests || []).map((item) => ({
        ...item,
        profile: profiles.find((profile) => profile.id === item.requester_id) || null,
      })),
    });
  } catch (error) {
    console.error("GET guest requests:", error);
    return fail("Erreur interne lors du chargement des demandes.", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as RequestBody | null;
    const requestId = body?.requestId?.trim();
    const action = body?.action;

    if (!requestId || !["accept", "decline"].includes(action || "")) {
      return fail("Demande ou action invalide.");
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) return fail("Connexion requise.", 401);

    const { data: guestRequest, error: requestError } = await supabase
      .from("live_guest_requests")
      .select("id, live_id, host_id, requester_id, status")
      .eq("id", requestId)
      .maybeSingle();

    if (requestError || !guestRequest) {
      return fail("Demande introuvable.", 404);
    }

    const access = await getLiveAccess(guestRequest.live_id);

    if (!access.ok) return fail(access.error, access.status);

    if (!access.canManageGuests || access.live.host_id !== guestRequest.host_id) {
      return fail("Tu n'es pas autorisé à traiter cette demande.", 403);
    }

    if (access.live.status !== "live") {
      return fail("Ce live n'est plus disponible.", 409);
    }

    if (guestRequest.status !== "pending") {
      return fail("Cette demande a déjà été traitée.", 409);
    }

    if (action === "decline") {
      const { data: updated, error } = await access.admin
        .from("live_guest_requests")
        .update({
          status: "declined",
          responded_at: new Date().toISOString(),
        })
        .eq("id", requestId)
        .eq("status", "pending")
        .select("id, status")
        .maybeSingle();

      if (error || !updated) {
        console.error("Decline guest request:", error);
        return fail("La demande n'a pas pu être refusée.", 409);
      }

      return NextResponse.json({ success: true, status: "declined" });
    }

    // Le créateur de l'invitation reste l'hôte :
    // la fonction SQL d'acceptation vérifie cette relation.
    const { data: existingInvitation, error: lookupError } =
      await access.admin
        .from("live_invitations")
        .select("id, status")
        .eq("live_id", guestRequest.live_id)
        .eq("inviter_id", access.live.host_id)
        .eq("invitee_id", guestRequest.requester_id)
        .eq("invitation_type", "guest")
        .in("status", ["pending", "accepted"])
        .maybeSingle();

    if (lookupError) {
      console.error("Guest invitation lookup:", lookupError);
      return fail("Impossible de vérifier l'invitation.", 500);
    }

    let invitation = existingInvitation;

    if (!invitation) {
      const { data: created, error: createError } = await access.admin
        .from("live_invitations")
        .insert({
          live_id: guestRequest.live_id,
          inviter_id: access.live.host_id,
          invitee_id: guestRequest.requester_id,
          invitation_type: "guest",
          status: "pending",
        })
        .select("id, status")
        .single();

      if (createError || !created) {
        console.error("Create guest invitation:", createError);
        return fail("Impossible de créer l'invitation.", 500);
      }

      invitation = created;
    }

    const { data: updatedRequest, error: updateError } = await access.admin
      .from("live_guest_requests")
      .update({
        status: "accepted",
        responded_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("id, status")
      .maybeSingle();

    if (updateError || !updatedRequest) {
      console.error("Update guest request:", updateError);
      return fail("L'invitation a été créée, mais la demande n'a pas été finalisée.", 409);
    }

    return NextResponse.json({
      success: true,
      status: "accepted",
      invitation,
    });
  } catch (error) {
    console.error("PATCH guest request:", error);
    return fail("Erreur interne lors du traitement de la demande.", 500);
  }
}
