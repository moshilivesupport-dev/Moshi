import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const ALLOWED_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
const ALLOWED_CATEGORIES = [
  "purchase",
  "transaction",
  "payment",
  "delivery",
  "user_behavior",
  "live",
  "account",
  "payout",
  "other",
] as const;
const ALLOWED_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const url = new URL(request.url);
    const rawPage = Number(url.searchParams.get("page"));
    const page = Number.isFinite(rawPage)
      ? Math.min(100000, Math.max(1, Math.floor(rawPage)))
      : 1;
    const rawStatus = url.searchParams.get("status");
    const status = ALLOWED_STATUSES.includes(rawStatus as (typeof ALLOWED_STATUSES)[number])
      ? rawStatus
      : null;
    const rawCategory = url.searchParams.get("category");
    const category = ALLOWED_CATEGORIES.includes(rawCategory as (typeof ALLOWED_CATEGORIES)[number])
      ? rawCategory
      : null;
    const search = (url.searchParams.get("q") || "")
      .trim()
      .slice(0, 80)
      .replace(/[%(),]/g, " ")
      .replace(/\s+/g, " ");

    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    let query = auth.adminClient
      .from("support_tickets")
      .select(
        "id,user_id,category,subject,description,order_id,stream_id,status,priority,admin_response,resolved_by,resolved_at,created_at,updated_at",
        { count: "exact" },
      )
      .in("category", [...ALLOWED_CATEGORIES])
      .order("created_at", { ascending: false })
      .range(from, to);

    if (status) query = query.eq("status", status);
    if (category) query = query.eq("category", category);
    if (search) {
      if (UUID.test(search)) {
        query = query.or(`id.eq.${search},order_id.eq.${search},user_id.eq.${search}`);
      } else {
        query = query.or(`subject.ilike.%${search}%,description.ilike.%${search}%`);
      }
    }

    const { data: rows, error, count } = await query;
    if (error) {
      console.error("Admin support inbox GET:", error);
      return NextResponse.json({ error: "Impossible de charger les demandes d'assistance." }, { status: 500 });
    }

    const userIds = [...new Set((rows ?? []).map((ticket) => ticket.user_id))];
    const orderIds = [...new Set((rows ?? []).map((ticket) => ticket.order_id).filter((id): id is string => Boolean(id)))];
    const [profilesResult, ordersResult] = await Promise.all([
      userIds.length
        ? auth.adminClient.from("profiles").select("id,username,full_name,avatar_url,phone,country").in("id", userIds)
        : Promise.resolve({ data: [], error: null }),
      orderIds.length
        ? auth.adminClient.from("orders").select("id,total_amount,currency,status,escrow_status,tracking_code,created_at").in("id", orderIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (profilesResult.error || ordersResult.error) {
      console.error("Admin support inbox relations:", profilesResult.error || ordersResult.error);
      return NextResponse.json({ error: "Impossible de charger les détails des dossiers." }, { status: 500 });
    }

    const profileById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
    const orderById = new Map((ordersResult.data ?? []).map((order) => [order.id, order]));
    const tickets = await Promise.all((rows ?? []).map(async (ticket) => {
      const authUser = await auth.adminClient.auth.admin.getUserById(ticket.user_id);
      return {
        ...ticket,
        user: {
          ...(profileById.get(ticket.user_id) ?? {}),
          email: authUser.data.user?.email ?? null,
        },
        order: ticket.order_id ? orderById.get(ticket.order_id) ?? null : null,
      };
    }));

    const total = count ?? 0;
    return NextResponse.json(
      { success: true, tickets, page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Admin support inbox error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const status = typeof body?.status === "string" ? body.status.trim() : "";
    const adminResponse = typeof body?.adminResponse === "string" ? body.adminResponse.trim() : "";
    const priority = typeof body?.priority === "string" ? body.priority.trim() : null;

    if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant de dossier invalide." }, { status: 400 });
    if (!ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])) {
      return NextResponse.json({ error: "Statut de dossier invalide." }, { status: 400 });
    }
    if (adminResponse.length > 3000) return NextResponse.json({ error: "La réponse ne doit pas dépasser 3000 caractères." }, { status: 400 });
    if (priority && !ALLOWED_PRIORITIES.includes(priority as (typeof ALLOWED_PRIORITIES)[number])) {
      return NextResponse.json({ error: "Priorité invalide." }, { status: 400 });
    }

    const isFinal = status === "resolved" || status === "closed";
    const updatePayload: Record<string, string | null> = {
      status,
      admin_response: adminResponse || null,
      resolved_by: isFinal ? auth.user.id : null,
      resolved_at: isFinal ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (priority) updatePayload.priority = priority;

    const { data, error } = await auth.adminClient
      .from("support_tickets")
      .update(updatePayload)
      .eq("id", id)
      .select("id,status,priority,admin_response,resolved_by,resolved_at,updated_at")
      .maybeSingle();

    if (error) {
      console.error("Admin support inbox PATCH:", error);
      return NextResponse.json({ error: "Impossible d'enregistrer le traitement du dossier." }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: "Dossier introuvable." }, { status: 404 });

    return NextResponse.json({ success: true, ticket: data }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Admin support inbox PATCH error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!UUID.test(id)) return NextResponse.json({ error: "Identifiant de dossier invalide." }, { status: 400 });

    const update: Record<string, unknown> = {};
    const nextStatus = typeof body?.status === "string" ? body.status : null;
    if (nextStatus) {
      if (!ALLOWED_STATUSES.includes(nextStatus as (typeof ALLOWED_STATUSES)[number])) {
        return NextResponse.json({ error: "Statut de dossier invalide." }, { status: 400 });
      }
      update.status = nextStatus;
      if (nextStatus === "resolved" || nextStatus === "closed") {
        update.resolved_by = auth.user.id;
        update.resolved_at = new Date().toISOString();
      } else {
        update.resolved_by = null;
        update.resolved_at = null;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body || {}, "admin_response") || Object.prototype.hasOwnProperty.call(body || {}, "adminResponse")) {
      const rawResponse = body.admin_response ?? body.adminResponse;
      const response = typeof rawResponse === "string" ? rawResponse.trim() : "";
      if (response.length > 4000) return NextResponse.json({ error: "La réponse ne doit pas dépasser 4000 caractères." }, { status: 400 });
      update.admin_response = response || null;
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "Aucune modification à enregistrer." }, { status: 400 });
    }

    update.updated_at = new Date().toISOString();
    const { data, error } = await auth.adminClient
      .from("support_tickets")
      .update(update)
      .eq("id", id)
      .select("id,user_id,category,subject,description,status,priority,admin_response,resolved_by,resolved_at,updated_at")
      .maybeSingle();

    if (error) {
      console.error("Admin disputes PATCH:", error);
      return NextResponse.json({ error: "Impossible d'enregistrer le traitement du dossier." }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: "Dossier introuvable." }, { status: 404 });

    return NextResponse.json({ success: true, ticket: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Admin disputes PATCH error:", error);
    return NextResponse.json({ error: "Une erreur interne est survenue." }, { status: 500 });
  }
}
