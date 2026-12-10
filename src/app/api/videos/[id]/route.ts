
import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VideoRow = {
  id: string;
  url: string;
  thumbnail_url: string | null;
  status: string | null;
  allow_download: boolean;
  storage_provider: string | null;
  storage_key: string | null;
  user_id: string;
  visibility: "public" | "followers" | "private";
};

type R2Metadata = {
  size: number;
  httpEtag?: string;
  httpMetadata?: {
    contentType?: string;
    contentDisposition?: string;
    cacheControl?: string;
  };
};

type R2ObjectBody = R2Metadata & {
  body: ReadableStream<Uint8Array>;
};

type R2Bucket = {
  head(key: string): Promise<R2Metadata | null>;
  get(
    key: string,
    options?: {
      range?: {
        offset: number;
        length: number;
      };
    }
  ): Promise<R2ObjectBody | null>;
};

async function getRequestUser(request: NextRequest, supabaseUrl: string, anonKey: string) {
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    const client = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.getUser(authorization.slice(7));
    if (error) {
      console.error("Vérification du jeton de lecture vidéo impossible :", error);
      return null;
    }
    return data.user;
  }

  const client = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: () => undefined,
    },
  });
  const { data, error } = await client.auth.getUser();
  if (error) {
    console.error("Vérification de la session cookie vidéo impossible :", error);
    return null;
  }
  return data.user;
}

function getStoragePath(value: string, supabaseUrl: string): string | null {
  try {
    if (!/^https?:\/\//i.test(value)) {
      const path = value.replace(/^\/+/, "");
      return path && !path.includes("..") ? path : null;
    }

    const parsed = new URL(value);
    const project = new URL(supabaseUrl);

    if (parsed.origin !== project.origin) return null;

    const marker = "/storage/v1/object/";
    const markerIndex = parsed.pathname.indexOf(marker);

    if (markerIndex === -1) return null;

    const objectPart = parsed.pathname.slice(
      markerIndex + marker.length
    );

    const prefix = /^(?:public|sign)\/videos\//;

    if (!prefix.test(objectPart)) return null;

    const path = decodeURIComponent(
      objectPart.replace(prefix, "")
    );

    if (!path || path.includes("..")) return null;

    return path;
  } catch {
    return null;
  }
}

function getR2Range(
  header: string | null,
  size: number
):
  | { offset: number; length: number; end: number }
  | null
  | "invalid" {
  if (!header) return null;

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());

  if (!match || size <= 0) return "invalid";

  const startText = match[1];
  const endText = match[2];

  if (!startText && !endText) return "invalid";

  let start: number;
  let end: number;

  if (!startText) {
    const suffixLength = Number(endText);

    if (
      !Number.isSafeInteger(suffixLength) ||
      suffixLength <= 0
    ) {
      return "invalid";
    }

    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(startText);

    if (!Number.isSafeInteger(start) || start >= size) {
      return "invalid";
    }

    if (!endText) {
      end = size - 1;
    } else {
      end = Number(endText);

      if (!Number.isSafeInteger(end) || end < start) {
        return "invalid";
      }

      end = Math.min(end, size - 1);
    }
  }

  return {
    offset: start,
    length: end - start + 1,
    end,
  };
}

function validR2Key(value: string): boolean {
  return (
    value.startsWith("videos/") &&
    !value.includes("..") &&
    !value.startsWith("/") &&
    value.length <= 1024
  );
}

async function getR2Bucket(): Promise<R2Bucket | null> {
  try {
    const context = await getCloudflareContext({
      async: true,
    });

    const bucket = (
      context.env as unknown as {
        MOSHI_MEDIA?: R2Bucket;
      }
    ).MOSHI_MEDIA;

    return bucket ?? null;
  } catch {
    console.error("Accès au stockage R2 indisponible.");
    return null;
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const wantsDownload = request.nextUrl.searchParams.get("download") === "1";
  const wantsWatermark = request.nextUrl.searchParams.get("watermark") === "1";
  const wantsThumbnail = request.nextUrl.searchParams.get("thumbnail") === "1";

  if (
    !id ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      id
    )
  ) {
    return NextResponse.json(
      { error: "Vidéo introuvable." },
      { status: 404 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    return NextResponse.json(
      { error: "Service vidéo temporairement indisponible." },
      { status: 503 }
    );
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  try {
    const { data: video, error } = await admin
      .from("videos")
      .select(
        "id,url,thumbnail_url,status,allow_download,storage_provider,storage_key,user_id,visibility"
      )
      .eq("id", id)
      .maybeSingle<VideoRow>();

    if (error) {
      console.error("Erreur de lecture des informations vidéo.");
      return NextResponse.json(
        { error: "Impossible de charger cette vidéo." },
        { status: 500 }
      );
    }

    if (!video) {
      return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });
    }

    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const viewer = anonKey ? await getRequestUser(request, supabaseUrl, anonKey) : null;

    // Les vidéos masquées du profil restent privées : propriétaire uniquement.
    if (video.status !== "published") {
      if (video.status !== "hidden" || !viewer || viewer.id !== video.user_id) {
        return NextResponse.json({ error: "Vidéo introuvable." }, { status: 404 });
      }
    }

    const visibility = video.visibility || "public";
    if (visibility !== "public") {
      if (!viewer) {
        return NextResponse.json(
          { error: "Connecte-toi pour voir cette vidéo." },
          { status: 401 }
        );
      }

      if (viewer.id !== video.user_id) {
        if (visibility === "private") {
          return NextResponse.json(
            { error: "Cette vidéo est privée." },
            { status: 403 }
          );
        }

        const { data: follow, error: followError } = await admin
          .from("follows")
          .select("follower_id")
          .eq("follower_id", viewer.id)
          .eq("following_id", video.user_id)
          .maybeSingle();

        if (followError) {
          console.error("Vérification de l'abonnement pour une vidéo restreinte impossible :", followError);
          return NextResponse.json(
            { error: "Impossible de vérifier l'accès à cette vidéo." },
            { status: 500 }
          );
        }

        if (!follow) {
          return NextResponse.json(
            { error: "Cette vidéo est réservée aux abonnés du créateur." },
            { status: 403 }
          );
        }
      }
    }

    if (wantsDownload && video.allow_download !== true) {
      return NextResponse.json(
        {
          error:
            "Le créateur n'autorise pas le téléchargement de cette vidéo.",
        },
        { status: 403 }
      );
    }

    const provider = video.storage_provider || "supabase";

    // ==========================================
    // CLOUDFLARE R2
    // ==========================================
    if (provider === "r2") {
      const bucket = await getR2Bucket();
      if (!bucket) {
        return NextResponse.json({ error: "Stockage vidéo temporairement indisponible." }, { status: 503 });
      }

      if (wantsThumbnail) {
        const thumbnailKey = video.thumbnail_url || "";
        if (!thumbnailKey.startsWith(`thumbnails/${video.user_id}/`) || thumbnailKey.includes("..") || thumbnailKey.startsWith("/")) {
          return NextResponse.json({ error: "Miniature introuvable." }, { status: 404 });
        }
        const thumbnail = await bucket.get(thumbnailKey);
        if (!thumbnail) return NextResponse.json({ error: "Miniature introuvable." }, { status: 404 });
        const headers = new Headers({
          "Content-Type": thumbnail.httpMetadata?.contentType || "image/jpeg",
          "Content-Length": String(thumbnail.size),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": visibility === "public" && video.status === "published" ? "public, max-age=3600, s-maxage=3600" : "private, no-store",
        });
        if (thumbnail.httpEtag) headers.set("ETag", thumbnail.httpEtag);
        return new NextResponse(thumbnail.body, { status: 200, headers });
      }

      const storageKey = video.storage_key || video.url;

      if (!storageKey || !validR2Key(storageKey)) {
        return NextResponse.json(
          { error: "Chemin de stockage R2 invalide." },
          { status: 404 }
        );
      }

      // head() récupère uniquement les métadonnées.
      const metadata = await bucket.head(storageKey);

      if (!metadata) {
        return NextResponse.json(
          { error: "Fichier vidéo introuvable." },
          { status: 404 }
        );
      }

      const range = getR2Range(
        request.headers.get("range"),
        metadata.size
      );

      if (range === "invalid") {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${metadata.size}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }

      // Une seule lecture du contenu, complète ou partielle.
      const object = await bucket.get(
        storageKey,
        range
          ? {
              range: {
                offset: range.offset,
                length: range.length,
              },
            }
          : undefined
      );

      if (!object) {
        return NextResponse.json(
          { error: "Fichier vidéo indisponible." },
          { status: 404 }
        );
      }

      const contentType =
        metadata.httpMetadata?.contentType ||
        "application/octet-stream";

      const headers = new Headers();

      headers.set("Content-Type", contentType);
      headers.set("Accept-Ranges", "bytes");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set(
        "Cache-Control",
        visibility === "public" && video.status === "published" ? "public, max-age=3600, s-maxage=3600" : "private, no-store"
      );

      headers.set(
        "Content-Length",
        String(range ? range.length : metadata.size)
      );

      if (metadata.httpEtag) {
        headers.set("ETag", metadata.httpEtag);
      }

      if (range) {
        headers.set(
          "Content-Range",
          `bytes ${range.offset}-${range.end}/${metadata.size}`
        );
      }

      headers.set(
        "Content-Disposition",
        wantsDownload && !wantsWatermark
          ? `attachment; filename="Moshi-${video.id}.mp4"`
          : "inline"
      );

      return new NextResponse(object.body, {
        status: range ? 206 : 200,
        headers,
      });
    }

    // ==========================================
    // SUPABASE STORAGE : ANCIENNES VIDÉOS
    // ==========================================
    if (provider !== "supabase") {
      return NextResponse.json(
        { error: "Fournisseur de stockage non reconnu." },
        { status: 500 }
      );
    }

    const storagePath = getStoragePath(
      video.url,
      supabaseUrl
    );

    if (!storagePath) {
      return NextResponse.json(
        { error: "Fichier vidéo indisponible." },
        { status: 404 }
      );
    }

    const { data: signed, error: signingError } =
      await admin.storage
        .from("videos")
        .createSignedUrl(
          storagePath,
          60,
          wantsDownload && !wantsWatermark
            ? { download: `Moshi-${video.id}.mp4` }
            : undefined
        );

    if (signingError || !signed?.signedUrl) {
      return NextResponse.json(
        { error: "Fichier vidéo temporairement indisponible." },
        { status: 503 }
      );
    }

    // Proxy le flux sur le même domaine Moshi : le canvas peut incruster
    // le vrai filigrane sans CORS et sans charger une copie Blob complète.
    const rangeHeader = request.headers.get("range");
    const upstream = await fetch(signed.signedUrl, {
      method: "GET",
      headers: rangeHeader ? { Range: rangeHeader } : undefined,
      cache: "no-store",
      redirect: "follow",
    });

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { error: "Fichier vidéo temporairement indisponible." },
        { status: upstream.status === 404 ? 404 : 503 }
      );
    }

    const headers = new Headers({
      "Content-Type": upstream.headers.get("content-type") || "video/mp4",
      "Cache-Control": "private, no-store, max-age=0",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
      "Content-Disposition":
        wantsDownload && !wantsWatermark
          ? `attachment; filename="Moshi-${video.id}.mp4"`
          : "inline",
    });
    for (const name of ["content-length", "content-range", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  } catch (error) {
    console.error("Erreur inattendue dans l'accès vidéo.");

    return NextResponse.json(
      {
        error:
          "Une erreur est survenue pendant le chargement de la vidéo.",
      },
      { status: 500 }
    );
  }
}
