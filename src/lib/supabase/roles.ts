import "server-only";

import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type MoshiRole = "acheteur" | "buyer" | "vendeur" | "seller" | "admin";

export async function requireRole(
  request: Request,
  allowedRoles: MoshiRole[]
) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return { ok: false as const, status: 401, error: "Authentification requise." };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return { ok: false as const, status: 500, error: "Configuration d'authentification indisponible." };
  }

  const verifier = createSupabaseClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { data, error } = await verifier.auth.getUser(match[1].trim());
  if (error || !data.user) {
    return { ok: false as const, status: 401, error: "Session invalide. Reconnecte-toi." };
  }

  let adminClient;
  try {
    adminClient = createAdminClient();
  } catch (error) {
    console.error("Moshi role guard configuration:", error);
    return { ok: false as const, status: 500, error: "Service momentanément indisponible." };
  }

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("role,seller_status")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Moshi role lookup:", profileError);
    return { ok: false as const, status: 500, error: "Impossible de vérifier les autorisations." };
  }

  if (!profile || !allowedRoles.includes(profile.role as MoshiRole)) {
    return { ok: false as const, status: 403, error: "Action non autorisée." };
  }

  if (profile.role === "admin") {
    const { data: adminRecord, error: adminError } = await adminClient
      .from("admin_users")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (adminError) {
      console.error("Moshi admin role lookup:", adminError);
      return { ok: false as const, status: 500, error: "Impossible de vérifier les autorisations." };
    }
    if (!adminRecord) {
      return { ok: false as const, status: 403, error: "Action non autorisée." };
    }
  }

  if (
    (profile.role === "seller" || profile.role === "vendeur") &&
    profile.seller_status !== "approved"
  ) {
    return { ok: false as const, status: 403, error: "Action non autorisée." };
  }

  return {
    ok: true as const,
    user: data.user as User,
    role: profile.role as MoshiRole,
    adminClient,
  };
}
