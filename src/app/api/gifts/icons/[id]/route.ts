import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GiftArtworkBucket = {
  get(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    size: number;
    httpEtag?: string;
    httpMetadata?: { contentType?: string; cacheControl?: string };
  } | null>;
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Illustration introuvable." }, { status: 404 });
  }

  try {
    const cloudflare = await getCloudflareContext({ async: true });
    const bucket = (cloudflare.env as unknown as { MOSHI_MEDIA?: GiftArtworkBucket }).MOSHI_MEDIA;
    if (!bucket) {
      return NextResponse.json({ error: "Stockage des illustrations indisponible." }, { status: 503 });
    }

    const object = await bucket.get(`gifts/icons/${id}.svg`);
    if (!object) {
      return NextResponse.json({ error: "Illustration introuvable." }, { status: 404 });
    }

    const headers = new Headers({
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(object.size),
    });
    if (object.httpEtag) headers.set("ETag", object.httpEtag);

    return new Response(object.body, { status: 200, headers });
  } catch (error) {
    console.error("Lecture illustration cadeau R2:", error);
    return NextResponse.json({ error: "Impossible de charger l’illustration." }, { status: 500 });
  }
}
