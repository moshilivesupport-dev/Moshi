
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

  const admin = createAdminClient();

  const { data: live, error: liveError } = await admin
    .from("lives")
    .select("id, host_id, status")
    .eq("id", liveId)
    .maybeSingle();

  if (liveError || !live) {
    return {
      ok: false as const,
      status: 404,
      error: "Live introuvable.",
    };
  }

  const isHost = live.host_id === user.id;

  let isModerator = false;

  if (!isHost) {
    const { data: moderator, error: moderatorError } = await admin
      .from("live_moderators")
      .select("id")
      .eq("live_id", liveId)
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
