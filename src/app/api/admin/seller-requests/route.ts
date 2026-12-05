import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { data: rows, error } = await auth.adminClient
      .from("seller_conversion_requests")
      .select("id,user_id,status,created_at,updated_at,reviewed_at,reviewed_by,admin_note,shop_name,business_description,country,city,category,products_description,product_source,sample_product_images,legal_compliance_confirmed")
      .order("created_at", { ascending: false })
      .limit(150);

    if (error) {
      console.error("Admin seller requests GET:", error);
      return NextResponse.json({ error: "Impossible de charger les candidatures vendeurs." }, { status: 500 });
    }

    const userIds = [...new Set((rows ?? []).map((row) => row.user_id))];
    const { data: profiles, error: profileError } = userIds.length
      ? await auth.adminClient.from("profiles").select("id,username,full_name,avatar_url,phone,country,city,role,seller_status").in("id", userIds)
      : { data: [], error: null };

    if (profileError) {
      console.error("Admin seller request profiles:", profileError);
      return NextResponse.json({ error: "Impossible de charger les profils des candidats." }, { status: 500 });
    }

    const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    const requests = await Promise.all((rows ?? []).map(async (row) => {
      const { data } = await auth.adminClient.auth.admin.getUserById(row.user_id);
      return {
        ...row,
        sample_product_images: Array.isArray(row.sample_product_images) ? row.sample_product_images : [],
        applicant: {
          ...(profileById.get(row.user_id) ?? {}),
          email: data.user?.email ?? null,
        },
      };
    }));

    return NextResponse.json({ requests }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin seller requests GET error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json().catch(() => null);
    const action = typeof body?.action === "string" ? body.action.trim() : "";
    if (action === "suspend" || action === "reactivate") {
      const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!UUID_PATTERN.test(userId)) return NextResponse.json({ error: "Identifiant vendeur invalide." }, { status: 400 });
      if (action === "suspend" && (reason.length < 5 || reason.length > 1000)) {
        return NextResponse.json({ error: "Le motif de suspension doit contenir entre 5 et 1000 caractères." }, { status: 400 });
      }
      const { data, error } = await auth.adminClient.rpc("admin_set_seller_suspension", {
        p_user_id: userId,
        p_action: action,
        p_admin_id: auth.user.id,
        p_reason: reason || null,
      });
      if (error) {
        console.error("Admin seller moderation:", error);
        const message = error.message || "";
        const status = /introuvable/i.test(message) ? 404 : /n’est pas actif|n’est pas suspendu/i.test(message) ? 409 : /accès administrateur/i.test(message) ? 403 : 500;
        return NextResponse.json({ error: status === 404 ? "Vendeur introuvable." : status === 409 ? message : status === 403 ? "Accès administrateur refusé." : "Impossible de modifier le statut de ce vendeur." }, { status });
      }
      return NextResponse.json({
        success: true,
        result: data,
        message: action === "suspend" ? "Vendeur suspendu et produits actifs bloqués." : "Vendeur réactivé. Les produits précédemment actifs ont été restaurés.",
      }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
    }

    const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
    const decision = typeof body?.decision === "string" ? body.decision.trim() : "";
    const adminNote = typeof body?.adminNote === "string" ? body.adminNote.trim() : "";

    if (!UUID_PATTERN.test(requestId)) return NextResponse.json({ error: "Identifiant de candidature invalide." }, { status: 400 });
    if (decision !== "approved" && decision !== "rejected") return NextResponse.json({ error: "Décision invalide." }, { status: 400 });
    if (adminNote.length > 1000) return NextResponse.json({ error: "La note ne doit pas dépasser 1000 caractères." }, { status: 400 });

    const { data, error } = await auth.adminClient.rpc("admin_review_seller_conversion_request", {
      p_request_id: requestId,
      p_decision: decision,
      p_admin_id: auth.user.id,
      p_admin_note: adminNote || null,
    });

    if (error) {
      const message = error.message || "";
      const status = /déjà été traitée/i.test(message) ? 409 : /introuvable/i.test(message) ? 404 : /accès administrateur/i.test(message) ? 403 : 500;
      console.error("Admin seller request review:", error);
      return NextResponse.json({ error: status === 409 ? "Cette candidature a déjà été traitée. Actualise la page." : status === 404 ? "Candidature introuvable." : status === 403 ? "Accès administrateur refusé." : "Impossible d'enregistrer la décision." }, { status });
    }

    return NextResponse.json({
      success: true,
      result: data,
      message: decision === "approved" ? "Candidature approuvée : le compte est maintenant vendeur." : "Candidature refusée : le compte reste acheteur.",
    }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin seller request POST error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}
