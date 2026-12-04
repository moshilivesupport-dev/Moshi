import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const userClient = await createClient();
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }

    const adminClient = createAdminClient();
    const { data: profile, error } = await adminClient
      .from("profiles")
      .select("id,role,seller_status")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Moshi profile API:", error);
      return NextResponse.json({ error: "Impossible de charger le profil." }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "Profil introuvable." }, { status: 404 });
    }

    let canAddProducts =
      (["seller", "vendeur"].includes(profile.role) && profile.seller_status === "approved");

    if (profile.role === "admin") {
      const { data: adminRecord, error: adminError } = await adminClient
        .from("admin_users")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (adminError) {
        console.error("Moshi profile admin verification:", adminError);
        return NextResponse.json({ error: "Impossible de vérifier le profil." }, { status: 500 });
      }
      canAddProducts = Boolean(adminRecord);
    }

    return NextResponse.json(
      { id: user.id, role: profile.role, seller_status: profile.seller_status, can_add_products: canAddProducts },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Moshi profile API error:", error);
    return NextResponse.json({ error: "Service momentanément indisponible." }, { status: 500 });
  }
}
