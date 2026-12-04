import { NextResponse } from "next/server";
import { requireRole } from "@/lib/supabase/roles";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function loadAuthorizedProduct(
  request: Request,
  id: string,
  shopId: string | null
) {
  const auth = await requireRole(request, ["seller", "vendeur", "admin"]);
  if (!auth.ok) return { response: fail(auth.error, auth.status) } as const;

  const { data: product, error } = await auth.adminClient
    .from("products")
    .select("id,seller_id,store_id,images,status")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Moshi product lookup:", error);
    return { response: fail("Impossible de vérifier le produit.", 500) } as const;
  }
  if (!product) return { response: fail("Produit introuvable.", 404) } as const;

  if (auth.role === "admin") {
    if (!shopId) return { response: fail("Boutique cible obligatoire pour une action administrateur.", 400) } as const;
    if (product.store_id !== shopId) return { response: fail("Action non autorisée.", 403) } as const;
  } else if (product.seller_id !== auth.user.id) {
    return { response: fail("Action non autorisée.", 403) } as const;
  }

  return { auth, product } as const;
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return fail("Corps de requête invalide.", 400); }

  const shopId = typeof body.shop_id === "string" ? body.shop_id : null;
  const result = await loadAuthorizedProduct(request, id, shopId);
  if ("response" in result) return result.response;

  const patch: Record<string, unknown> = {};
  if (typeof body.name === "string") {
    const name = body.name.trim();
    if (name.length < 3 || name.length > 120) return fail("Le nom doit contenir entre 3 et 120 caractères.", 400);
    patch.title = name;
  }
  if (typeof body.description === "string") patch.description = body.description.trim();
  if (body.price_fcfa !== undefined) {
    const price = Number(body.price_fcfa);
    if (!Number.isSafeInteger(price) || price <= 0) return fail("Prix invalide.", 400);
    patch.price = price;
  }
  if (body.stock !== undefined) {
    const stock = Number(body.stock);
    if (!Number.isSafeInteger(stock) || stock < 0) return fail("Stock invalide.", 400);
    patch.stock = stock;
  }
  if (body.status !== undefined) {
    if (!["draft", "active", "out_of_stock"].includes(String(body.status))) return fail("Statut invalide.", 400);
    patch.status = body.status;
  }
  if (body.promo_price_fcfa !== undefined) {
    const promo = body.promo_price_fcfa === null ? null : Number(body.promo_price_fcfa);
    const base = Number(patch.price ?? (await result.auth.adminClient.from("products").select("price").eq("id", id).single()).data?.price);
    if (promo !== null && (!Number.isSafeInteger(promo) || promo <= 0 || promo >= base)) return fail("Prix promotionnel invalide.", 400);
    patch.promo_price_fcfa = promo;
  }
  if (Object.keys(patch).length === 0) return fail("Aucune modification fournie.", 400);
  patch.updated_at = new Date().toISOString();

  const { error } = await result.auth.adminClient.from("products").update(patch).eq("id", id);
  if (error) {
    console.error("Moshi product update:", error);
    return fail("Impossible de modifier le produit.", 500);
  }

  if (result.auth.role === "admin") {
    const { error: auditError } = await result.auth.adminClient.from("audit_log").insert({
      actor_id: result.auth.user.id,
      action: "product_updated",
      product_id: id,
      shop_id: result.product.store_id,
      details: { fields: Object.keys(patch) },
    });
    if (auditError) {
      console.error("Moshi product audit:", auditError);
      return fail("Modification effectuée mais journalisation échouée. Vérification nécessaire.", 500);
    }
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const shopId = url.searchParams.get("shop_id");
  const result = await loadAuthorizedProduct(request, id, shopId);
  if ("response" in result) return result.response;

  const { error } = await result.auth.adminClient.from("products").delete().eq("id", id);
  if (error) {
    console.error("Moshi product delete:", error);
    return fail("Impossible de supprimer le produit.", 500);
  }

  if (result.auth.role === "admin") {
    const { error: auditError } = await result.auth.adminClient.from("audit_log").insert({
      actor_id: result.auth.user.id,
      action: "product_deleted",
      product_id: null,
      shop_id: result.product.store_id,
      details: { deleted_product_id: id },
    });
    if (auditError) {
      console.error("Moshi product delete audit:", auditError);
      return fail("Suppression effectuée mais journalisation échouée.", 500);
    }
  }

  return NextResponse.json({ success: true });
}
