import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Capability = "seller" | "artist";

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json().catch(() => null);
    const capability = body?.capability;
    const enabled = body?.enabled;

    if (capability !== "seller" && capability !== "artist") {
      return NextResponse.json(
        { error: "Statut à modifier invalide." },
        { status: 400 }
      );
    }

    if (typeof enabled !== "boolean") {
      return NextResponse.json(
        { error: "Choisis si le statut doit être activé ou désactivé." },
        { status: 400 }
      );
    }

    const { data, error } = await auth.adminClient.rpc(
      "admin_set_own_account_capability",
      {
        p_admin_id: auth.user.id,
        p_capability: capability as Capability,
        p_enabled: enabled,
      }
    );

    if (error) {
      console.error("Admin self-service account capability:", error);
      const message = error.message || "";
      const status = /accès administrateur/i.test(message)
        ? 403
        : /introuvable|invalide/i.test(message)
          ? 400
          : 500;
      return NextResponse.json(
        {
          error:
            status === 403
              ? "Accès administrateur refusé."
              : status === 400
                ? "Le compte ou le statut demandé est invalide."
                : "Impossible de modifier ce statut pour le moment.",
        },
        { status }
      );
    }

    return NextResponse.json(
      {
        success: true,
        result: data,
        message:
          capability === "seller"
            ? enabled
              ? "Statut Vendeur activé immédiatement."
              : "Statut Vendeur désactivé."
            : enabled
              ? "Statut Artiste activé immédiatement."
              : "Statut Artiste désactivé.",
      },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Admin self-service capability route:", error);
    return NextResponse.json(
      { error: "Une erreur interne est survenue." },
      { status: 500 }
    );
  }
}
