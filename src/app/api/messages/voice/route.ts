import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_SIZE = 10 * 1024 * 1024;
const AUDIO_TYPES: Record<string, string> = {
  "audio/mp4": "m4a",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/aac": "aac",
};

interface R2Bucket {
  put(key: string, value: ArrayBuffer, options?: {
    httpMetadata?: { contentType?: string; cacheControl?: string };
    customMetadata?: Record<string, string>;
  }): Promise<unknown>;
  head(key: string): Promise<{ size: number } | null>;
  get(key: string, options?: { range?: { offset: number; length?: number } }): Promise<{
    body: ReadableStream<Uint8Array>;
    size: number;
  } | null>;
  delete(key: string): Promise<void>;
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function getBucket(): Promise<R2Bucket> {
  const context = await getCloudflareContext({ async: true });
  const bucket = (context.env as unknown as { MOSHI_MEDIA?: R2Bucket }).MOSHI_MEDIA;
  if (!bucket) throw new Error("Le stockage R2 MOSHI_MEDIA est indisponible.");
  return bucket;
}

async function getAuth() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { ok: false as const, response: jsonError("Connecte-toi pour utiliser les messages vocaux.", 401) };
  return { ok: true as const, supabase, user };
}

function parseRange(header: string | null, size: number): { offset: number; length: number } | null | false {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size <= 0) return false;
  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return false;
  end = Math.min(end, size - 1);
  return { offset: start, length: end - start + 1 };
}

function validKey(key: string, senderId: string) {
  return new RegExp("^messages-audio/" + senderId + "/[0-9a-f-]{36}\\.(m4a|webm|ogg|mp3|wav|aac)$", "i").test(key);
}

export async function POST(request: NextRequest) {
  let uploadedKey: string | null = null;
  let bucket: R2Bucket | null = null;
  try {
    const auth = await getAuth();
    if (!auth.ok) return auth.response;

    const form = await request.formData();
    const file = form.get("file");
    const conversationId = form.get("conversationId");
    const durationValue = form.get("durationMs");

    if (!(file instanceof File)) return jsonError("Enregistrement vocal manquant.");
    if (typeof conversationId !== "string" || !isUuid(conversationId)) return jsonError("Conversation invalide.");

    const { data: members, error: membersError } = await auth.supabase
      .from("conversation_members")
      .select("user_id")
      .eq("conversation_id", conversationId);
    if (membersError) return jsonError("Impossible de vérifier cette conversation.", 403);

    const memberIds = (members || []).map((member) => member.user_id);
    if (!memberIds.includes(auth.user.id)) return jsonError("Tu n'as pas accès à cette conversation.", 403);
    const recipients = memberIds.filter((id) => id !== auth.user.id);
    if (recipients.length !== 1) return jsonError("Les messages vocaux sont disponibles dans les conversations privées à deux.", 400);

    const mime = file.type.split(";")[0].trim().toLowerCase();
    const extension = AUDIO_TYPES[mime];
    if (!extension) return jsonError("Format audio non accepté sur cet appareil.");
    if (file.size <= 0 || file.size > MAX_AUDIO_SIZE) return jsonError("Le vocal doit faire moins de 10 Mo.");

    let durationMs: number | null = null;
    if (typeof durationValue === "string" && durationValue.trim()) {
      const parsed = Number(durationValue);
      if (!Number.isInteger(parsed) || parsed < 500 || parsed > 180000) return jsonError("Durée du vocal invalide.");
      durationMs = parsed;
    }

    bucket = await getBucket();
    const key = `messages-audio/${auth.user.id}/${crypto.randomUUID()}.${extension}`;
    await bucket.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: mime, cacheControl: "private, no-store" },
      customMetadata: { ownerId: auth.user.id, mediaType: "private-message-audio" },
    });
    uploadedKey = key;

    const { data: message, error: insertError } = await auth.supabase
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: auth.user.id,
        receiver_id: recipients[0],
        content: "🎤 Message vocal",
        attachment_url: key,
        message_type: "audio",
        read: false,
      })
      .select("id,conversation_id,sender_id,receiver_id,content,read,created_at,attachment_url,message_type,video_id")
      .single();

    if (insertError || !message) {
      console.error("Enregistrement message vocal :", insertError);
      await bucket.delete(key);
      uploadedKey = null;
      return jsonError("Impossible d'enregistrer ce message vocal.", 500);
    }

    return NextResponse.json({ success: true, message, durationMs }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Envoi message vocal :", error);
    if (uploadedKey && bucket) {
      try { await bucket.delete(uploadedKey); } catch (cleanupError) { console.error("Nettoyage vocal R2 :", cleanupError); }
    }
    return jsonError("Impossible d'envoyer le message vocal.", 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuth();
    if (!auth.ok) return auth.response;
    const messageId = request.nextUrl.searchParams.get("messageId");
    if (!messageId || !isUuid(messageId)) return jsonError("Identifiant de message invalide.");

    const { data: message, error } = await auth.supabase
      .from("messages")
      .select("id,sender_id,attachment_url,message_type")
      .eq("id", messageId)
      .maybeSingle();

    if (error || !message || message.message_type !== "audio" || !message.attachment_url) {
      return jsonError("Message vocal introuvable ou inaccessible.", 404);
    }
    if (!validKey(message.attachment_url, message.sender_id)) return jsonError("Référence audio invalide.", 400);

    const bucket = await getBucket();
    const metadata = await bucket.head(message.attachment_url);
    if (!metadata) return jsonError("Fichier vocal introuvable.", 404);

    const range = parseRange(request.headers.get("range"), metadata.size);
    if (range === false) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${metadata.size}` } });
    const object = await bucket.get(message.attachment_url, range ? { range } : undefined);
    if (!object) return jsonError("Fichier vocal introuvable.", 404);

    const extension = message.attachment_url.split(".").pop()?.toLowerCase() || "";
    const contentTypes: Record<string, string> = {
      m4a: "audio/mp4", webm: "audio/webm", ogg: "audio/ogg",
      mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac",
    };
    const headers = new Headers({
      "Content-Type": contentTypes[extension] || "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    if (range) {
      headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${metadata.size}`);
      headers.set("Content-Length", String(range.length));
      return new NextResponse(object.body, { status: 206, headers });
    }
    headers.set("Content-Length", String(metadata.size));
    return new NextResponse(object.body, { status: 200, headers });
  } catch (error) {
    console.error("Lecture message vocal :", error);
    return jsonError("Impossible de lire ce message vocal.", 500);
  }
}
