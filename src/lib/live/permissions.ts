import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function getLiveAccess(liveId: string) {
  const userClient = await createClient();

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return {
      ok: false as const,
      status: 401,
      error: "Connexion requise.",
    };
  }

  // Certains écrans transmettent le nom de salle LiveKit ("live-<uuid>")
  // alors que la table lives attend uniquement l'UUID.
  const normalizedLiveId = liveId.trim().replace(/^live-/, "");

  if (!normalizedLiveId) {
    return {
      ok: false as const,
      status: 400,
      error: "Identifiant du live invalide.",
    };
  }

  const admin = createAdminClient();

  let live: { id: string; host_id: string; status: string } | null = null;
  let liveError: { message: string; code?: string } | null = null;

  const adminLookup = await admin
    .from("lives")
    .select("id, host_id, status")
    .eq("id", normalizedLiveId)
    .maybeSingle();

  live = adminLookup.data;
  liveError = adminLookup.error;

  // Repli limité à la lecture : si la clé serveur ne peut pas lire la ligne,
  // on tente la session authentifiée, soumise aux règles RLS habituelles.
  if (!live && liveError) {
    console.error("Lecture du live avec le client admin impossible :", {
      code: liveError.code,
      message: liveError.message,
    });

    const userLookup = await userClient
      .from("lives")
      .select("id, host_id, status")
      .eq("id", normalizedLiveId)
      .maybeSingle();

    if (userLookup.error) {
      console.error("Lecture du live avec la session utilisateur impossible :", {
        code: userLookup.error.code,
        message: userLookup.error.message,
      });

      return {
        ok: false as const,
        status: 500,
        error: "Impossible de vérifier ce live pour le moment.",
      };
    }

    live = userLookup.data;
  } else if (!live) {
    // Une ligne absente côté admin peut être visible par la session RLS
    // si les clés/projets sont configurés différemment entre les runtimes.
    const userLookup = await userClient
      .from("lives")
      .select("id, host_id, status")
      .eq("id", normalizedLiveId)
      .maybeSingle();

    if (userLookup.error) {
      console.error("Lecture RLS du live impossible :", {
        code: userLookup.error.code,
        message: userLookup.error.message,
      });
    } else {
      live = userLookup.data;
    }
  }

  if (!live) {
    return {
      ok: false as const,
      status: liveError ? 500 : 404,
      error: liveError
        ? "Impossible de vérifier ce live pour le moment."
        : "Live introuvable. Vérifie le lien du live et réessaie.",
    };
  }

  const isHost = live.host_id === user.id;

  let isModerator = false;

  if (!isHost) {
    const { data: moderator, error: moderatorError } = await admin
      .from("live_moderators")
      .select("id")
      .eq("live_id", normalizedLiveId)
      .eq("host_id", live.host_id)
      .eq("moderator_id", user.id)
      .maybeSingle();

    if (moderatorError) {
      console.error("Vérification modérateur :", moderatorError);

      return {
        ok: false as const,
        status: 500,
        error: "Impossible de vérifier les permissions.",
      };
    }

    isModerator = !!moderator;
  }

  return {
    ok: true as const,
    user,
    admin,
    live,
    isHost,
    isModerator,
    canManageGuests: isHost || isModerator,
  };
}
