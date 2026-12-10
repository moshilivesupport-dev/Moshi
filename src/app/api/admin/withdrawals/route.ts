import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const ALLOWED_STATUSES = ["pending", "approved", "rejected", "paid", "cancelled"] as const;

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const url = new URL(request.url);
    const requestedPage = Number(url.searchParams.get("page"));
    const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
    const requestedStatus = url.searchParams.get("status");
    const status = ALLOWED_STATUSES.includes(requestedStatus as (typeof ALLOWED_STATUSES)[number])
      ? requestedStatus
      : null;
    const search = (url.searchParams.get("q") || "").trim().slice(0, 80).replace(/[,%()]/g, " ");
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = auth.adminClient
      .from("withdrawals")
      .select(
        "id,user_id,amount,currency,method,destination,status,reference,admin_note,created_at,updated_at,processed_at,processed_by",
        { count: "exact" }
      )
      .like("reference", "creator-withdrawal:%")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (status) query = query.eq("status", status);

    if (search) {
      const { data: profiles, error: profileError } = await auth.adminClient
        .from("profiles")
        .select("id")
        .or(`username.ilike.%${search}%,full_name.ilike.%${search}%,phone.ilike.%${search}%`)
        .limit(100);

      if (profileError) {
        console.error("Admin withdrawal profile search:", profileError);
        return NextResponse.json({ error: "Impossible d'effectuer cette recherche." }, { status: 500 });
      }

      const matchingIds = (profiles ?? []).map((profile) => profile.id);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(search);
      const conditions = [
        ...(isUuid ? [`id.eq.${search}`, `user_id.eq.${search}`] : []),
        ...(matchingIds.length ? [`user_id.in.(${matchingIds.join(",")})`] : []),
      ];

      if (conditions.length === 0) {
        query = query.eq("id", "00000000-0000-0000-0000-000000000000");
      } else {
        query = query.or(conditions.join(","));
      }
    }

    const { data, error, count } = await query;
    if (error) {
      console.error("Admin withdrawals GET:", error);
      return NextResponse.json({ error: "Impossible de charger les demandes de retrait." }, { status: 500 });
    }

    const userIds = [...new Set((data ?? []).map((item) => item.user_id))];
    const { data: profileRows, error: profilesError } = userIds.length
      ? await auth.adminClient
          .from("profiles")
          .select("id,username,full_name,avatar_url,phone,country")
          .in("id", userIds)
      : { data: [], error: null };

    if (profilesError) {
      console.error("Admin withdrawal profiles:", profilesError);
      return NextResponse.json({ error: "Impossible de charger les profils des demandeurs." }, { status: 500 });
    }

    const profileMap = new Map((profileRows ?? []).map((profile) => [profile.id, profile]));
    const withdrawals = (data ?? []).map((item) => ({
      ...item,
      seller: profileMap.get(item.user_id) ?? null,
    }));

    const total = count ?? 0;
    return NextResponse.json(
      { success: true, withdrawals, page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Admin withdrawals error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await request.json().catch(() => null) as
      | { withdrawalId?: string; status?: string; adminNote?: string }
      | null;
    const withdrawalId = body?.withdrawalId;
    const status = body?.status;
    const adminNote = typeof body?.adminNote === "string" ? body.adminNote.slice(0, 1000) : "";

    if (!withdrawalId || !/^[0-9a-f-]{36}$/i.test(withdrawalId)) {
      return NextResponse.json({ error: "Référence de retrait invalide." }, { status: 400 });
    }
    if (!["approved", "rejected", "paid"].includes(status || "")) {
      return NextResponse.json({ error: "Statut demandé invalide." }, { status: 400 });
    }

    const { data, error } = await auth.adminClient.rpc("admin_review_creator_withdrawal", {
      p_withdrawal_id: withdrawalId,
      p_new_status: status,
      p_admin_note: adminNote,
      p_admin_id: auth.user.id,
    });

    if (error) {
      console.error("Admin withdrawal review:", error);
      return NextResponse.json({ error: error.message || "Impossible de mettre à jour ce retrait." }, { status: 400 });
    }

    return NextResponse.json({ success: true, result: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Admin withdrawal PATCH error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}
