import { NextResponse } from "next/server";
import { requireRole } from "@/lib/supabase/roles";

export const dynamic = "force-dynamic";

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const auth = await requireRole(request, ["seller", "vendeur", "admin"]);
  if (!auth.ok) return fail(auth.error, auth.status);

  let query = auth.adminClient.from("stores").select("id,name,owner_id,status").order("created_at", { ascending: true });
  if (auth.role !== "admin") query = query.eq("owner_id", auth.user.id);

  const { data, error } = await query;
  if (error) {
    console.error("Moshi product shops:", error);
    return fail("Impossible de charger les boutiques.", 500);
  }

  const includeProducts = new URL(request.url).searchParams.get("include_products") === "1";
  if (includeProducts && auth.role === "admin") {
    const activeShops = (data ?? []).filter((shop: any) => shop.status === "active");
    const activeShopIds = activeShops.map((shop: any) => shop.id);
    let products: any[] = [];
    if (activeShopIds.length > 0) {
      const { data: productRows, error: productsError } = await auth.adminClient
        .from("products")
        .select("id,title,price,currency,stock,images,store_id")
        .eq("status", "active")
        .gt("stock", 0)
        .in("store_id", activeShopIds)
        .order("created_at", { ascending: false });
      if (productsError) {
        console.error("Moshi admin live products:", productsError);
        return fail("Impossible de charger les produits des boutiques.", 500);
      }
      products = productRows ?? [];
    }
    const storeNames = new Map(activeShops.map((shop: any) => [shop.id, shop.name]));
    return NextResponse.json({
      shops: data ?? [],
      products: products.map((product: any) => ({
        ...product,
        store_name: storeNames.get(product.store_id) ?? null,
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  return NextResponse.json({ shops: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const auth = await requireRole(request, ["seller", "vendeur", "admin"]);
  if (!auth.ok) return fail(auth.error, auth.status);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("Corps de requête invalide.", 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const price = Number(body.price_fcfa);
  const promoPrice = body.promo_price_fcfa == null || body.promo_price_fcfa === "" ? null : Number(body.promo_price_fcfa);
  const stock = Number(body.stock);
  const images = Array.isArray(body.images) ? body.images : [];
  const variants = Array.isArray(body.variants) ? body.variants : [];
  const publish = body.publish === true;
  const shopId = typeof body.shop_id === "string" ? body.shop_id : null;
  const categoryId = typeof body.category_id === "string" ? body.category_id : null;

  if (name.length < 3 || name.length > 120) return fail("Le nom doit contenir entre 3 et 120 caractères.", 400);
  if (description.length < 10 || description.length > 2000) return fail("La description doit contenir entre 10 et 2000 caractères.", 400);
  if (!Number.isSafeInteger(price) || price <= 0) return fail("Le prix doit être un entier positif en FCFA.", 400);
  if (promoPrice !== null && (!Number.isSafeInteger(promoPrice) || promoPrice <= 0 || promoPrice >= price)) {
    return fail("Le prix promotionnel doit être positif et inférieur au prix normal.", 400);
  }
  if (!Number.isSafeInteger(stock) || stock < 0) return fail("Le stock doit être un entier supérieur ou égal à zéro.", 400);
  if (images.length < 1 || images.length > 8) return fail("Ajoute entre 1 et 8 photos.", 400);
  if (variants.length > 50) return fail("Trop de variantes.", 400);

  for (const image of images) {
    if (!image || typeof image !== "object") return fail("Photo invalide.", 400);
    const item = image as { key?: unknown; url?: unknown };
    if (typeof item.key !== "string" || typeof item.url !== "string") return fail("Photo invalide.", 400);
    if (!item.key.startsWith(`products/${auth.user.id}/`) || !/^products\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(item.key)) {
      return fail("Une photo ne vous appartient pas.", 403);
    }
  }

  if (auth.role === "admin" && !shopId) return fail("La boutique cible est obligatoire pour une action administrateur.", 400);

  let isTestStore = false;
  if (auth.role === "admin" && shopId) {
    const targetShopLookup = await auth.adminClient
      .from("stores")
      .select("id,is_test_store")
      .eq("id", shopId)
      .maybeSingle();
    let targetShopId: string | null = targetShopLookup.data?.id ?? null;
    if (targetShopLookup.error) {
      if (/is_test_store/i.test(targetShopLookup.error.message)) {
        const fallback = await auth.adminClient.from("stores").select("id").eq("id", shopId).maybeSingle();
        if (fallback.error) return fail("Impossible de vérifier la boutique cible.", 500);
        targetShopId = fallback.data?.id ?? null;
      } else {
        console.error("Moshi admin target shop lookup:", targetShopLookup.error);
        return fail("Impossible de vérifier la boutique cible.", 500);
      }
    }
    if (!targetShopId) return fail("Boutique introuvable.", 404);
    isTestStore = targetShopLookup.data?.is_test_store === true;
  }

  if (auth.role !== "admin") {
    const address = typeof body.shop_address === "string" ? body.shop_address.trim() : "";
    const country = typeof body.shop_country === "string" ? body.shop_country.trim() : "";
    if (address.length < 3 || address.length > 500) return fail("Adresse de boutique invalide.", 400);
    if (country.length < 2 || country.length > 100) return fail("Pays de boutique invalide.", 400);

    const ownedShopLookup = await auth.adminClient
      .from("stores")
      .select("id,is_test_store")
      .eq("owner_id", auth.user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    let ownedShopId: string | null = ownedShopLookup.data?.id ?? null;
    if (ownedShopLookup.error) {
      if (/is_test_store/i.test(ownedShopLookup.error.message)) {
        const fallback = await auth.adminClient.from("stores").select("id").eq("owner_id", auth.user.id).order("created_at", { ascending: true }).limit(1).maybeSingle();
        if (fallback.error) return fail("Impossible de vérifier la boutique.", 500);
        ownedShopId = fallback.data?.id ?? null;
      } else {
        console.error("Moshi seller shop lookup:", ownedShopLookup.error);
        return fail("Impossible de vérifier la boutique.", 500);
      }
    }
    if (!ownedShopId) return fail("Boutique introuvable. Termine d'abord la création de ta boutique.", 404);
    isTestStore = ownedShopLookup.data?.is_test_store === true;

    // A TEST shop remains pending and cannot be made public by product creation.
    const shopPatch: Record<string, unknown> = {
      address,
      country,
      updated_at: new Date().toISOString(),
    };
    if (!isTestStore) shopPatch.status = "active";

    const { error: shopUpdateError } = await auth.adminClient
      .from("stores")
      .update(shopPatch)
      .eq("id", ownedShopId)
      .eq("owner_id", auth.user.id);
    if (shopUpdateError) {
      console.error("Moshi seller shop update:", shopUpdateError);
      return fail("Impossible d'enregistrer l'adresse de la boutique.", 500);
    }
  }

  const promoStart = typeof body.promo_start === "string" && body.promo_start ? body.promo_start : null;
  const promoEnd = typeof body.promo_end === "string" && body.promo_end ? body.promo_end : null;
  if (promoStart && promoEnd && new Date(promoEnd).getTime() <= new Date(promoStart).getTime()) {
    return fail("La fin de promotion doit être postérieure au début.", 400);
  }

  const { data, error } = await auth.adminClient.rpc("create_product_secure", {
    p_actor_id: auth.user.id,
    p_shop_id: shopId,
    p_name: name,
    p_description: description || null,
    p_category_id: categoryId,
    p_price_fcfa: price,
    p_promo_price_fcfa: promoPrice,
    p_promo_start: promoStart,
    p_promo_end: promoEnd,
    p_stock: stock,
    p_images: images,
    p_variants: variants,
    p_publish: publish,
  });

  if (error) {
    console.error("Moshi create product:", error);
    const message = error.message || "";
    if (message.includes("FORBIDDEN")) return fail("Action non autorisée.", 403);
    if (message.includes("SHOP_NOT_FOUND")) return fail("Boutique introuvable.", 404);
    if (message.includes("SHOP_REQUIRED")) return fail("Boutique cible obligatoire.", 400);
    if (/INVALID_|Le prix|Nom/i.test(message)) return fail("Les informations du produit sont invalides.", 400);
    return fail("Impossible d'enregistrer le produit.", 500);
  }

  const resultingStatus = isTestStore || !publish
    ? "draft"
    : stock === 0
      ? "out_of_stock"
      : "active";

  return NextResponse.json(
    { success: true, product_id: data, status: resultingStatus, test_store: isTestStore },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
