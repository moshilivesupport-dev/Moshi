import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.email) {
      return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password) return NextResponse.json({ error: "Mot de passe requis." }, { status: 400 });

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password,
    });
    if (verifyError) {
      return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) {
      console.error("Suppression du compte Moshi :", deleteError);
      return NextResponse.json({ error: "La suppression du compte a échoué. Contacte le centre d’aide." }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST delete account:", error);
    return NextResponse.json({ error: "Erreur pendant la suppression du compte." }, { status: 500 });
  }
}
