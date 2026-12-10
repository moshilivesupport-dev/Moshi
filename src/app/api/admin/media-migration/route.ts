import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { requireAdmin } from "@/lib/supabase/admin";
import type { SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface R2Bucket {
  head(key: string): Promise<{ size: number } | null>;
  put(
    key: string,
    value: ArrayBuffer,
    options?: {
      httpMetadata?: {
        contentType?: string;
        cacheControl?: string;
      };
    }
  ): Promise<unknown>;
}

type StorageEntry = {
  name: string;
  id?: string | null;
  metadata?: { mimetype?: string; size?: number } | null;
};

async function listFiles(
  admin: SupabaseClient,
  prefix = ""
): Promise<string[]> {
  const storage = admin.storage.from("live-covers");
  const files: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await storage.list(prefix, {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Lecture Supabase Storage impossible : ${error.message}`);

    const entries = (data || []) as StorageEntry[];
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id == null && entry.metadata == null) {
        files.push(...await listFiles(admin, path));
      } else {
        files.push(path);
      }
    }

    if (entries.length < 100) break;
    offset += entries.length;
  }

  return files;
}

async function stableUuid(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function extensionFor(mimeType: string, sourcePath: string): string {
  const mime = mimeType.split(";")[0].trim().toLowerCase();
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  const sourceExtension = sourcePath.split(".").pop()?.toLowerCase();
  if (sourceExtension === "jpeg") return "jpg";
  if (sourceExtension === "jpg" || sourceExtension === "png" || sourceExtension === "webp") {
    return sourceExtension;
  }
  throw new Error("Format de couverture non pris en charge.");
}

export async function POST() {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const context = await getCloudflareContext({ async: true });
    const env = context.env as unknown as { MOSHI_MEDIA?: R2Bucket };
    if (!env.MOSHI_MEDIA) {
      return NextResponse.json({ error: "Le bucket R2 MOSHI_MEDIA est introuvable." }, { status: 503 });
    }

    const admin = auth.adminClient;
    const storage = admin.storage.from("live-covers");
    const paths = await listFiles(admin);
    const { data: lives, error: livesError } = await admin
      .from("lives")
      .select("id,settings");
    if (livesError) throw new Error(`Lecture des références de lives impossible : ${livesError.message}`);

    const results: Array<{ source: string; key: string; status: "copied" | "already_in_r2"; referencesUpdated: number; bytes: number }> = [];

    for (const path of paths) {
      const ownerId = path.split("/")[0];
      if (!/^[a-f0-9-]{36}$/i.test(ownerId)) {
        throw new Error(`Chemin de couverture inattendu : ${path}`);
      }

      const { data: file, error: downloadError } = await storage.download(path);
      if (downloadError || !file) {
        throw new Error(`Téléchargement Supabase impossible pour ${path} : ${downloadError?.message || "fichier absent"}`);
      }

      const contentType = file.type || "image/jpeg";
      const extension = extensionFor(contentType, path);
      const basename = path.split("/").pop()!.replace(/\.[^.]+$/, "");
      const safeBasename = /^[a-f0-9-]{36}$/i.test(basename) ? basename : await stableUuid(path);
      const key = `live-covers/${ownerId}/${safeBasename}.${extension}`;
      const existing = await env.MOSHI_MEDIA.head(key);
      let bytes = file.size;
      let copied = false;

      if (!existing || existing.size !== file.size) {
        await env.MOSHI_MEDIA.put(key, await file.arrayBuffer(), {
          httpMetadata: {
            contentType,
            cacheControl: "public, max-age=31536000, immutable",
          },
        });
        const verified = await env.MOSHI_MEDIA.head(key);
        if (!verified || verified.size !== file.size) {
          throw new Error(`Vérification R2 échouée pour ${path}`);
        }
        bytes = verified.size;
        copied = true;
      } else {
        bytes = existing.size;
      }

      const oldPublicUrl = storage.getPublicUrl(path).data.publicUrl;
      const newUrl = `/api/media?key=${encodeURIComponent(key)}`;
      let referencesUpdated = 0;

      for (const live of lives || []) {
        const settings = live.settings && typeof live.settings === "object"
          ? { ...(live.settings as Record<string, unknown>) }
          : {};
        const coverUrl = settings.coverUrl;
        if (typeof coverUrl === "string" && (
          coverUrl === oldPublicUrl ||
          coverUrl.includes(`/storage/v1/object/public/live-covers/${path}`) ||
          coverUrl.includes(`/storage/v1/object/sign/live-covers/${path}`)
        )) {
          settings.coverUrl = newUrl;
          const { error: updateError } = await admin
            .from("lives")
            .update({ settings })
            .eq("id", live.id);
          if (updateError) {
            throw new Error(`Mise à jour de la couverture du live ${live.id} impossible : ${updateError.message}`);
          }
          referencesUpdated += 1;
        }
      }

      results.push({
        source: path,
        key,
        status: copied ? "copied" : "already_in_r2",
        referencesUpdated,
        bytes,
      });
    }

    return NextResponse.json({
      success: true,
      sourceBucket: "live-covers",
      destinationBucket: "moshi",
      total: results.length,
      copied: results.filter((item) => item.status === "copied").length,
      alreadyInR2: results.filter((item) => item.status === "already_in_r2").length,
      referencesUpdated: results.reduce((sum, item) => sum + item.referencesUpdated, 0),
      totalBytes: results.reduce((sum, item) => sum + item.bytes, 0),
      sourceFilesPreserved: true,
      results,
    });
  } catch (error) {
    console.error("Migration des couvertures de lives vers R2 :", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Migration impossible.",
      sourceFilesPreserved: true,
    }, { status: 500 });
  }
}
