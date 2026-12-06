import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GiftModelBucket = {
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    size: number;
    httpEtag?: string;
  } | null>;
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
  }

  try {
    const cloudflare = await getCloudflareContext({ async: true });
    const bucket = (cloudflare.env as unknown as { MOSHI_MEDIA?: GiftModelBucket }).MOSHI_MEDIA;
    if (!bucket) {
      return NextResponse.json({ error: "Stockage 3D indisponible." }, { status: 503 });
    }

    const object = await bucket.get(`gifts/models/${id}.glb`);
    if (!object) {
      return NextResponse.json({ error: "Modèle 3D non publié." }, { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": "model/gltf-binary",
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(object.size),
      "Access-Control-Allow-Origin": "*",
    });
    if (object.httpEtag) headers.set("ETag", object.httpEtag);
    return new Response(object.body, { status: 200, headers });
  } catch (error) {
    console.error("Lecture modèle 3D cadeau R2:", error);
    return NextResponse.json({ error: "Impossible de charger le modèle 3D." }, { status: 500 });
  }
}
