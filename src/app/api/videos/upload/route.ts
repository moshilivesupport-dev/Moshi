
import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCloudflareContext } from "@opennextjs/cloudflare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 500 * 1024 * 1024;
const DIRECT_UPLOAD_MAX_SIZE = 50 * 1024 * 1024;
const PART_SIZE = 8 * 1024 * 1024;
const MAX_PARTS = 100;
const MAX_DURATION = 45;
const R2_ACCOUNT_ID = "fbf72e425130d0627348015cd944946d";
const R2_BUCKET_NAME = "moshi";
const R2_REGION = "auto";

type R2Credentials = { accessKeyId: string; secretAccessKey: string };

async function getR2Credentials(): Promise<R2Credentials> {
  const context = await getCloudflareContext({ async: true });
  const env = context.env as unknown as {
    R2_ACCESS_KEY_ID?: string;
    R2_SECRET_ACCESS_KEY?: string;
  };
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    throw new Error(
      "Identifiants R2 absents : ajoute R2_ACCESS_KEY_ID et R2_SECRET_ACCESS_KEY aux secrets du Worker."
    );
  }
  return {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  };
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const keyBytes = new Uint8Array(key);
  const rawKey = new ArrayBuffer(keyBytes.byteLength);
  new Uint8Array(rawKey).set(keyBytes);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value));
}

async function createPresignedPartUrl(
  session: UploadSession,
  partNumber: number,
  credentials: R2Credentials
): Promise<string> {
  const uploadId = session.upload_id;
  if (!uploadId) throw new Error("Identifiant multipart R2 manquant.");
  const now = new Date();
  const date = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const shortDate = date.slice(0, 8);
  const host = `${R2_BUCKET_NAME}.${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const path = `/${session.object_key.split("/").map(awsEncode).join("/")}`;
  const scope = `${shortDate}/${R2_REGION}/s3/aws4_request`;
  const parameters: Array<[string, string]> = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${credentials.accessKeyId}/${scope}`],
    ["X-Amz-Date", date],
    ["X-Amz-Expires", "7200"],
    ["X-Amz-SignedHeaders", "host"],
    ["partNumber", String(partNumber)],
    ["uploadId", uploadId],
  ];
  const canonicalQuery = parameters
    .map(([key, value]) => [awsEncode(key), awsEncode(value)] as const)
    .sort(([aKey, aValue], [bKey, bValue]) =>
      aKey === bKey ? aValue.localeCompare(bValue) : aKey.localeCompare(bKey)
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const canonicalRequest = [
    "PUT",
    path,
    canonicalQuery,
    `host:${host}`,
    "",
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    date,
    scope,
    toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest))),
  ].join("\n");

  const dateKey = await hmacSha256(
    new TextEncoder().encode(`AWS4${credentials.secretAccessKey}`),
    shortDate
  );
  const regionKey = await hmacSha256(dateKey, R2_REGION);
  const serviceKey = await hmacSha256(regionKey, "s3");
  const signingKey = await hmacSha256(serviceKey, "aws4_request");
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}


const ALLOWED_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);

type UploadedPart = {
  partNumber: number;
  etag: string;
};

type UploadSession = {
  id: string;
  user_id: string;
  object_key: string;
  upload_id: string | null;
  file_size: number;
  mime_type: string;
  expected_parts: number;
  status: string;
  expires_at: string;
  metadata?: Record<string, unknown>;
};

type R2Multipart = {
  uploadPart(
    partNumber: number,
    value: ArrayBuffer
  ): Promise<UploadedPart>;
  complete(parts: UploadedPart[]): Promise<unknown>;
  abort(): Promise<void>;
};

type R2Bucket = {
  put(key: string, value: ReadableStream<Uint8Array> | ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<{ key: string; size: number; etag: string; httpEtag?: string }>;
  createMultipartUpload(
    key: string,
    options?: {
      httpMetadata?: {
        contentType?: string;
      };
    }
  ): Promise<{
    key: string;
    uploadId: string;
  }>;

  resumeMultipartUpload(
    key: string,
    uploadId: string
  ): R2Multipart;

  head(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
};

function jsonError(message: string, status = 400, errorId?: string, reason?: string) {
  return NextResponse.json(
    { error: message, ...(reason ? { reason } : {}), ...(errorId ? { errorId } : {}) },
    {
      status,
      headers: errorId ? { "x-moshi-error-id": errorId } : undefined,
    }
  );
}

function getServices() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error("Configuration Supabase manquante.");
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return { supabaseUrl, anonKey, admin };
}

type UploadAuthFailure = { errorId: string; reason: string };

function rememberAuthFailure(request: NextRequest, errorId: string, reason: string) {
  (request as NextRequest & { moshiAuthFailure?: UploadAuthFailure }).moshiAuthFailure = {
    errorId,
    reason: reason.slice(0, 120),
  };
}

function unauthorizedUploadResponse(request: NextRequest) {
  const failure = (request as NextRequest & { moshiAuthFailure?: UploadAuthFailure }).moshiAuthFailure;
  return jsonError(
    "Ta session a expiré, reconnecte-toi.",
    401,
    failure?.errorId || crypto.randomUUID().slice(0, 8),
    failure?.reason || "invalid_or_expired_access_token"
  );
}

async function authenticate(request: NextRequest) {
  const errorId = crypto.randomUUID().slice(0, 8);
  const authorization = request.headers.get("authorization");
  const path = new URL(request.url).pathname;
  const hasAuthorization = Boolean(authorization);
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!bearerMatch) {
    console.warn("MOSHI_UPLOAD_AUTH", {
      errorId, path, method: request.method, hasAuthorization,
      bearerFormatValid: false, tokenExpired: null, signatureValid: false,
      userId: null, reason: hasAuthorization ? "authorization_format_invalid" : "authorization_missing",
    });
    rememberAuthFailure(request, errorId, hasAuthorization ? "authorization_format_invalid" : "authorization_missing");
    return null;
  }

  const token = bearerMatch[1].trim();
  if (!token) {
    console.warn("MOSHI_UPLOAD_AUTH", {
      errorId, path, method: request.method, hasAuthorization,
      bearerFormatValid: true, tokenExpired: null, signatureValid: false,
      userId: null, reason: "bearer_token_empty",
    });
    rememberAuthFailure(request, errorId, "bearer_token_empty");
    return null;
  }

  // Décodage local à titre de diagnostic uniquement. La validation réelle
  // de signature, expiration, révocation et utilisateur est faite par Supabase Auth.
  let tokenExpired: boolean | null = null;
  let tokenIssuerMatchesProject: boolean | null = null;
  try {
    const payloadPart = token.split(".")[1];
    if (payloadPart) {
      const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
      tokenExpired = typeof payload.exp === "number" ? payload.exp * 1000 <= Date.now() : null;
      const expectedIssuer = `${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")}/auth/v1`;
      tokenIssuerMatchesProject = typeof payload.iss === "string" && payload.iss === expectedIssuer;
    }
  } catch {
    // Supabase Auth reste l'autorité cryptographique.
  }

  try {
    const { admin, supabaseUrl } = getServices();
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) {
      console.warn("MOSHI_UPLOAD_AUTH", {
        errorId, path, method: request.method, hasAuthorization,
        bearerFormatValid: true, tokenExpired, tokenIssuerMatchesProject,
        signatureValid: false, userId: null,
        authStatus: error?.status ?? null, authCode: error?.code ?? null,
        reason: error?.code || error?.message || "supabase_auth_rejected",
        authProjectConfigured: Boolean(supabaseUrl),
      });
      rememberAuthFailure(request, errorId, String(error?.code || "supabase_auth_rejected"));
      return null;
    }
    console.info("MOSHI_UPLOAD_AUTH", {
      errorId, path, method: request.method, hasAuthorization,
      bearerFormatValid: true, tokenExpired: tokenExpired ?? false,
      tokenIssuerMatchesProject, signatureValid: true,
      userId: data.user.id, reason: "authenticated",
    });
    return data.user;
  } catch (error) {
    console.error("MOSHI_UPLOAD_AUTH_CONFIG", {
      errorId, path, method: request.method,
      reason: error instanceof Error ? error.message : "auth_configuration_error",
      hasAuthorization, bearerFormatValid: true, tokenExpired,
      signatureValid: false, userId: null,
    });
    rememberAuthFailure(request, errorId, "auth_configuration_error");
    return null;
  }
}
async function getBucket(): Promise<R2Bucket> {
  const context = await getCloudflareContext({ async: true });

  const bucket = (
    context.env as unknown as {
      MOSHI_MEDIA?: R2Bucket;
    }
  ).MOSHI_MEDIA;

  if (!bucket) {
    throw new Error("Le bucket R2 MOSHI_MEDIA est indisponible.");
  }

  return bucket;
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

function isValidSession(session: UploadSession) {
  return (
    session.status === "initiated" &&
    new Date(session.expires_at).getTime() > Date.now()
  );
}

class UploadForbiddenError extends Error {
  readonly code = "UPLOAD_SESSION_OWNER_MISMATCH";
  constructor() {
    super("L'utilisateur authentifié ne possède pas cette session d'upload.");
    this.name = "UploadForbiddenError";
  }
}

async function getSession(
  sessionId: string,
  userId: string
): Promise<UploadSession | null> {
  const { admin } = getServices();

  const { data, error } = await admin
    .from("video_upload_sessions")
    .select(
      "id,user_id,object_key,upload_id,file_size,mime_type,expected_parts,status,expires_at,metadata"
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (error) {
    console.error("Lecture session upload impossible :", error);
    throw new Error("Impossible de vérifier la session d'upload.");
  }
  if (!data) return null;
  if (data.user_id !== userId) throw new UploadForbiddenError();

  return data as UploadSession;
}

async function markSession(
  sessionId: string,
  userId: string,
  status: "completed" | "aborted"
) {
  const { admin } = getServices();

  const { error } = await admin
    .from("video_upload_sessions")
    .update({ status })
    .eq("id", sessionId)
    .eq("user_id", userId);

  if (error) {
    console.error("Mise à jour session impossible :", error);
    throw new Error("Impossible de mettre à jour la session.");
  }
}

async function findExistingVideo(
  storageKey: string,
  userId: string
): Promise<string | null> {
  const { admin } = getServices();

  const { data, error } = await admin
    .from("videos")
    .select("id")
    .eq("storage_provider", "r2")
    .eq("storage_key", storageKey)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Recherche vidéo existante impossible :", error);
    throw new Error("Impossible de vérifier la vidéo.");
  }

  return data?.id ?? null;
}

function normalizeParts(
  input: unknown,
  expectedParts: number
): UploadedPart[] | null {
  if (!Array.isArray(input) || input.length !== expectedParts) {
    return null;
  }

  const parts: UploadedPart[] = [];
  const seen = new Set<number>();

  for (const item of input) {
    const partNumber = Number(item?.partNumber);
    const etag = String(item?.etag || "");

    if (
      !Number.isInteger(partNumber) ||
      partNumber < 1 ||
      partNumber > expectedParts ||
      !etag ||
      etag.length > 256 ||
      seen.has(partNumber)
    ) {
      return null;
    }

    seen.add(partNumber);
    parts.push({ partNumber, etag });
  }

  parts.sort((a, b) => a.partNumber - b.partNumber);

  for (let index = 0; index < parts.length; index++) {
    if (parts[index].partNumber !== index + 1) {
      return null;
    }
  }

  return parts;
}

async function saveVideo(
  bucket: R2Bucket,
  session: UploadSession,
  userId: string,
  caption: string,
  duration: number,
  visibility: "public" | "followers" | "private",
  allowComments: boolean,
  allowShare: boolean,
  allowDownload: boolean,
  soundId: string | null,
  thumbnailKey: string | null
): Promise<string> {
  const { admin } = getServices();

  const { data, error } = await admin
    .from("videos")
    .insert({
      user_id: userId,
      url: session.object_key,
      thumbnail_url: thumbnailKey,
      storage_provider: "r2",
      storage_key: session.object_key,
      caption,
      duration_seconds: duration,
      status: "published",
      visibility,
      allow_comments: allowComments,
      allow_share: allowShare,
      allow_download: allowDownload,
      sound_id: soundId,
      is_public: visibility !== "private",
    })
    .select("id")
    .single();

  if (!error && data) {
    return data.id;
  }

  // Évite de créer un doublon si la requête a été répétée.
  const existingId = await findExistingVideo(
    session.object_key,
    userId
  );

  if (existingId) return existingId;

  console.error("Insertion vidéo impossible :", error);

  try {
    await bucket.delete(session.object_key);
    if (thumbnailKey) await bucket.delete(thumbnailKey);
  } catch (cleanupError) {
    console.error(
      "Suppression du fichier R2 après échec de la base impossible :",
      cleanupError
    );
    throw new Error(
      "L'enregistrement de la vidéo a échoué et le nettoyage du fichier doit être vérifié."
    );
  }

  throw new Error(
    "Vidéo envoyée, mais son enregistrement a échoué. Le fichier temporaire a été supprimé."
  );
}

async function abortMultipart(
  bucket: R2Bucket,
  session: UploadSession
) {
  if (!session.upload_id) {
    await bucket.delete(session.object_key);
    return;
  }
  try {
    await bucket
      .resumeMultipartUpload(
        session.object_key,
        session.upload_id
      )
      .abort();
  } catch (error) {
    const completedObject = await bucket.head(session.object_key);
    if (completedObject) {
      await bucket.delete(session.object_key);
      return;
    }
    console.error("Annulation multipart R2 impossible :", error);
    throw new Error("Impossible de confirmer l'annulation de l'envoi vidéo.");
  }
}

// POST : création et finalisation.
export async function POST(request: NextRequest) {
  let action = "unknown";
  try {
    const user = await authenticate(request);

    if (!user) {
      return unauthorizedUploadResponse(request);
    }

    const body = await request.json().catch(() => null);

    if (!body || typeof body.action !== "string") {
      return jsonError("Action manquante.");
    }
    action = body.action;

    const { admin } = getServices();

    // CRÉER UNE SESSION.
    if (body.action === "create") {
      const errorId = crypto.randomUUID().slice(0, 8);
      const fileName = String(body.fileName || "video").slice(0, 180);
      const fileSize = Number(body.fileSize);
      const mimeType = String(body.mimeType || "");
      const duration = Number(body.durationSeconds);

      if (
        !Number.isSafeInteger(fileSize) ||
        fileSize <= 0 ||
        fileSize > MAX_FILE_SIZE
      ) {
        return jsonError("Vidéo trop lourde (max 500 Mo).");
      }

      if (!ALLOWED_TYPES.has(mimeType)) {
        return jsonError("Format non pris en charge.");
      }

      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        duration > MAX_DURATION
      ) {
        return jsonError(
          "Durée vidéo invalide (maximum 45 secondes)."
        );
      }

      const useDirectUpload = fileSize <= DIRECT_UPLOAD_MAX_SIZE;
      if (!useDirectUpload) await getR2Credentials();
      const expectedParts = useDirectUpload ? 1 : Math.ceil(fileSize / PART_SIZE);

      if (expectedParts < 1 || expectedParts > MAX_PARTS) {
        return jsonError("Nombre de parties invalide.");
      }

      const extension =
        mimeType === "video/quicktime"
          ? "mov"
          : mimeType === "video/webm"
            ? "webm"
            : "mp4";

      const objectKey =
        `videos/${user.id}/${crypto.randomUUID()}.${extension}`;

      const bucket = await getBucket();

      const multipart = useDirectUpload ? null : await bucket.createMultipartUpload(objectKey, {
        httpMetadata: { contentType: mimeType },
      });

      const expiresAt = new Date(
        Date.now() + 2 * 60 * 60 * 1000
      ).toISOString();

      const { data: session, error: insertError } = await admin
        .from("video_upload_sessions")
        .insert({
          user_id: user.id,
          object_path: objectKey,
          object_key: objectKey,
          upload_id: multipart?.uploadId ?? null,
          file_size: fileSize,
          mime_type: mimeType,
          expected_parts: expectedParts,
          metadata: {
            object_key: objectKey,
            upload_id: multipart?.uploadId ?? null,
            upload_mode: useDirectUpload ? "direct" : "multipart",
            uploaded_parts: [],
            file_name: fileName,
            file_size: fileSize,
            mime_type: mimeType,
            duration_seconds: duration,
            expected_parts: expectedParts,
          },
          status: "initiated",
          expires_at: expiresAt,
        })
        .select("id,expected_parts")
        .single();

      if (insertError || !session) {
        try {
          if (multipart) await bucket.resumeMultipartUpload(objectKey, multipart.uploadId).abort();
        } catch (cleanupError) {
          console.error("Nettoyage multipart impossible :", cleanupError);
        }

        console.error("Création session Supabase impossible :", {
          errorId,
          provider: "Supabase",
          operation: "insert video_upload_sessions",
          code: insertError?.code,
          message: insertError?.message,
          details: insertError?.details,
          hint: insertError?.hint,
          userId: user.id,
          objectKey,
          fileSize,
          mimeType,
        });

        return jsonError(
          "Impossible de créer la session d'upload.",
          500,
          errorId
        );
      }

      return NextResponse.json({
        success: true,
        sessionId: session.id,
        partSize: PART_SIZE,
        expectedParts: session.expected_parts,
        uploadMode: useDirectUpload ? "direct" : "multipart",
      });
    }

    // Reprendre une session existante après interruption ou rechargement.
    if (body.action === "resume") {
      const sessionId = String(body.sessionId || "");
      if (!validUuid(sessionId)) return jsonError("Session invalide.");
      const session = await getSession(sessionId, user.id);
      if (!session) return jsonError("Session introuvable.", 404);

      const existingVideoId = await findExistingVideo(session.object_key, user.id);
      if (existingVideoId) {
        return NextResponse.json({ success: true, completedVideoId: existingVideoId });
      }
      if (!isValidSession(session)) return jsonError("Session expirée ou introuvable.", 404);

      const metadata = session.metadata || {};
      if (
        metadata.file_name !== String(body.fileName || "") ||
        Number(metadata.file_size) !== Number(body.fileSize) ||
        metadata.mime_type !== String(body.mimeType || "")
      ) {
        return jsonError("Le fichier sélectionné ne correspond pas à cette session.", 409);
      }

      const bucket = await getBucket();
      const directObject = !session.upload_id ? await bucket.head(session.object_key) : null;
      const directUploaded = Boolean(directObject && directObject.size === session.file_size);
      const uploadedParts = Array.isArray(metadata.uploaded_parts)
        ? metadata.uploaded_parts as UploadedPart[]
        : [];

      return NextResponse.json({
        success: true,
        sessionId: session.id,
        uploadMode: session.upload_id ? "multipart" : "direct",
        partSize: PART_SIZE,
        expectedParts: session.expected_parts,
        uploadedParts,
        directUploaded,
      });
    }

    // Relayer au Worker les erreurs des PUT multipart effectués directement dans R2.
    if (body.action === "reportPartError") {
      const sessionId = String(body.sessionId || "");
      const partNumber = Number(body.partNumber);
      if (!validUuid(sessionId) || !Number.isInteger(partNumber) || partNumber < 1) {
        return jsonError("Rapport de transfert invalide.");
      }
      const session = await getSession(sessionId, user.id);
      if (!session || !session.upload_id || partNumber > session.expected_parts) {
        return jsonError("Session introuvable.", 404);
      }
      const errorId = crypto.randomUUID().slice(0, 8);
      console.error("Erreur de stockage R2 multipart :", {
        errorId,
        action: "upload_part",
        sessionId,
        userId: user.id,
        partNumber,
        httpStatus: Number(body.httpStatus) || 0,
        providerCode: String(body.providerCode || "").slice(0, 160),
        providerMessage: String(body.providerMessage || "").slice(0, 500),
        storageResponse: String(body.storageResponse || "").slice(0, 3000),
      });
      return jsonError("L'envoi est momentanément indisponible, réessaie plus tard", 502, errorId);
    }

    // Enregistrer chaque ETag côté serveur pour permettre la reprise après fermeture.
    if (body.action === "recordPart") {
      const sessionId = String(body.sessionId || "");
      const partNumber = Number(body.partNumber);
      const etag = String(body.etag || "");
      if (!validUuid(sessionId) || !Number.isInteger(partNumber) || partNumber < 1 || !etag || etag.length > 256) {
        return jsonError("Confirmation de partie invalide.");
      }
      const session = await getSession(sessionId, user.id);
      if (!session || !session.upload_id || !isValidSession(session) || partNumber > session.expected_parts) {
        return jsonError("Session expirée ou introuvable.", 404);
      }
      const metadata = session.metadata || {};
      const previous = Array.isArray(metadata.uploaded_parts) ? metadata.uploaded_parts as UploadedPart[] : [];
      const uploadedParts = [...previous.filter((part) => part.partNumber !== partNumber), { partNumber, etag }]
        .sort((a, b) => a.partNumber - b.partNumber);
      const { error: updateError } = await admin
        .from("video_upload_sessions")
        .update({ metadata: { ...metadata, uploaded_parts: uploadedParts } })
        .eq("id", session.id)
        .eq("user_id", user.id);
      if (updateError) throw new Error(`SUPABASE_RECORD_PART_FAILED code=${updateError.code || "unknown"} message=${updateError.message}`);
      return NextResponse.json({ success: true, uploadedParts });
    }

    // Générer une URL signée courte pour transférer chaque partie directement vers R2.
    if (body.action === "signPart") {
      const sessionId = String(body.sessionId || "");
      const partNumber = Number(body.partNumber);
      if (!validUuid(sessionId) || !Number.isInteger(partNumber) || partNumber < 1) {
        return jsonError("Paramètres de partie invalides.");
      }
      const session = await getSession(sessionId, user.id);
      if (!session || !isValidSession(session) || !session.upload_id || partNumber > session.expected_parts) {
        return jsonError("Session expirée ou introuvable.", 404);
      }
      const credentials = await getR2Credentials();
      const uploadUrl = await createPresignedPartUrl(session, partNumber, credentials);
      return NextResponse.json({ success: true, uploadUrl });
    }

    // FINALISER UNE SESSION.
    if (body.action === "complete") {
      const sessionId = String(body.sessionId || "");

      const caption =
        typeof body.caption === "string"
          ? body.caption.trim().slice(0, 2200)
          : "";

      const duration = Number(body.durationSeconds);
      const visibility = body.visibility === "followers" || body.visibility === "private"
        ? body.visibility
        : "public";
      const allowComments = body.allowComments !== false;
      const allowShare = body.allowShare !== false;
      const allowDownload = body.allowDownload === true;
      const soundId = body.soundId == null || body.soundId === ""
        ? null
        : String(body.soundId);
      if (soundId && !validUuid(soundId)) {
        return jsonError("Son sélectionné invalide.");
      }

      if (!validUuid(sessionId)) {
        return jsonError("Session invalide.");
      }

      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        duration > MAX_DURATION
      ) {
        return jsonError("Durée vidéo invalide.");
      }

      const session = await getSession(sessionId, user.id);

      if (!session) {
        return jsonError(
          "Session expirée ou introuvable.",
          404
        );
      }

      if (session.status === "aborted") {
        return jsonError("Cette session a été annulée.", 409);
      }

      // Déjà enregistrée : renvoyer le même identifiant.
      const existingId = await findExistingVideo(
        session.object_key,
        user.id
      );

      if (existingId) {
        if (session.status !== "completed") {
          await markSession(
            session.id,
            user.id,
            "completed"
          );
        }

        return NextResponse.json({
          success: true,
          videoId: existingId,
        });
      }

      const bucket = await getBucket();

      let metadata = await bucket.head(session.object_key);

      if (!metadata) {
        if (!isValidSession(session)) {
          return jsonError(
            "Session expirée ou introuvable.",
            404
          );
        }

        if (!session.upload_id) return jsonError("Le fichier n'a pas été reçu intégralement.", 409);
        const parts = normalizeParts(body.parts, session.expected_parts);

        if (!parts) {
          return jsonError(
            "Les parties envoyées sont absentes ou invalides."
          );
        }

        const multipart = bucket.resumeMultipartUpload(
          session.object_key,
          session.upload_id
        );

        try {
          await multipart.complete(parts);
        } catch (completeError) {
          metadata = await bucket.head(session.object_key);

          if (!metadata) {
            console.error("Finalisation multipart R2 impossible :", completeError);
            return jsonError(
              "Impossible de finaliser la vidéo. Réessaie.",
              502
            );
          }

          console.warn(
            "R2 a confirmé l'objet malgré une réponse de finalisation en erreur :",
            completeError
          );
        }

        if (!metadata) {
          metadata = await bucket.head(session.object_key);
        }

        if (!metadata) {
          return jsonError(
            "R2 ne confirme pas encore la disponibilité de la vidéo.",
            503
          );
        }
      }

      if (metadata.size !== session.file_size) {
        try {
          await bucket.delete(session.object_key);
        } catch (cleanupError) {
          console.error("Nettoyage du fichier invalide impossible :", cleanupError);
          throw new Error("Le fichier vidéo invalide n'a pas pu être supprimé du stockage.");
        }

        await markSession(
          session.id,
          user.id,
          "aborted"
        );

        return jsonError(
          "La taille du fichier reçu est incorrecte.",
          400
        );
      }

      let thumbnailKey: string | null = null;
      if (typeof body.thumbnailDataUrl === "string" && body.thumbnailDataUrl.length > 0) {
        const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(body.thumbnailDataUrl);
        if (!match || match[1].length > 1_400_000) return jsonError("La miniature vidéo est invalide.", 400);
        const binary = atob(match[1]);
        const thumbnailBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        if (thumbnailBytes.byteLength > 1024 * 1024) return jsonError("La miniature vidéo est trop volumineuse.", 400);
        thumbnailKey = `thumbnails/${user.id}/${session.id}.jpg`;
        await bucket.put(thumbnailKey, thumbnailBytes, {
          httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" },
        });
      }

      let videoId: string;
      try {
        videoId = await saveVideo(
          bucket,
          session,
          user.id,
          caption,
          duration,
          visibility,
          allowComments,
          allowShare,
          allowDownload,
          soundId,
          thumbnailKey
        );
      } catch (saveError) {
        await markSession(session.id, user.id, "aborted");
        throw saveError;
      }

      await markSession(
        session.id,
        user.id,
        "completed"
      );

      return NextResponse.json({
        success: true,
        videoId,
      });
    }

    return jsonError("Action POST inconnue.");
  } catch (error) {
    if (error instanceof UploadForbiddenError) {
      const errorId = crypto.randomUUID().slice(0, 8);
      console.warn("MOSHI_UPLOAD_AUTHZ", { errorId, reason: error.code, status: 403 });
      return jsonError("Accès refusé à cette session d'upload.", 403, errorId, "upload_session_owner_mismatch");
    }
    const errorId = crypto.randomUUID().slice(0, 8);
    const errorMessage = error instanceof Error ? error.message : "Erreur inconnue";
    const missingVariables = errorMessage.includes("Identifiants R2 absents")
      ? ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]
      : [];
    console.error("Erreur API upload vidéo :", {
      errorId,
      provider: "Cloudflare R2 / Supabase",
      action,
      httpStatus: (error as { status?: number; statusCode?: number })?.status ?? (error as { statusCode?: number })?.statusCode ?? null,
      code: (error as { code?: string })?.code ?? null,
      missingVariables,
      message: errorMessage,
      storageResponse: (error as { response?: unknown })?.response ?? errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    });

    return jsonError("L'envoi est momentanément indisponible, réessaie plus tard", 503, errorId);
  }
}

// PUT : envoyer une partie du fichier.
export async function PUT(request: NextRequest) {
  try {
    const user = await authenticate(request);

    if (!user) {
      return unauthorizedUploadResponse(request);
    }

    const sessionId =
      request.nextUrl.searchParams.get("sessionId");

    const partNumber = Number(
      request.nextUrl.searchParams.get("partNumber")
    );

    if (
      !sessionId ||
      !validUuid(sessionId) ||
      !Number.isInteger(partNumber) ||
      partNumber < 1 ||
      partNumber > MAX_PARTS
    ) {
      return jsonError("Paramètres d'upload invalides.");
    }

    const session = await getSession(sessionId, user.id);

    if (!session || !isValidSession(session)) {
      return jsonError(
        "Session expirée ou introuvable.",
        404
      );
    }

    if (partNumber > session.expected_parts) {
      return jsonError("Numéro de partie invalide.");
    }

    const expectedSize =
      partNumber < session.expected_parts
        ? PART_SIZE
        : session.file_size -
          PART_SIZE * (session.expected_parts - 1);

    const bucket = await getBucket();

    if (!session.upload_id) {
      if (partNumber !== 1 || session.file_size > DIRECT_UPLOAD_MAX_SIZE || !request.body) {
        return jsonError("Paramètres de transfert direct invalides.");
      }
      const contentLength = Number(request.headers.get("content-length") || 0);
      if (contentLength && contentLength !== session.file_size) {
        return jsonError("Taille de fichier incorrecte.");
      }

      // Les Workers Cloudflare exigent une longueur connue pour un ReadableStream
      // transmis à R2. Le mode direct est limité à 50 Mio : on lit donc le corps
      // en ArrayBuffer, puis on vérifie sa taille exacte avant l'écriture R2.
      const data = await request.arrayBuffer();
      if (data.byteLength !== session.file_size || data.byteLength > DIRECT_UPLOAD_MAX_SIZE) {
        return jsonError("Données vidéo incomplètes ou taille incorrecte.", 400);
      }

      const uploaded = await bucket.put(session.object_key, data, {
        httpMetadata: { contentType: session.mime_type },
      });
      const stored = await bucket.head(session.object_key);
      if (!stored || stored.size !== session.file_size) {
        await bucket.delete(session.object_key);
        throw new Error(`R2_DIRECT_SIZE_MISMATCH expected=${session.file_size} actual=${stored?.size ?? 0}`);
      }
      return NextResponse.json({ partNumber: 1, etag: uploaded.etag || uploaded.httpEtag || "direct" });
    }

    const data = await request.arrayBuffer();
    if (data.byteLength !== expectedSize || data.byteLength > PART_SIZE) {
      return jsonError("Données de partie incomplètes ou invalides.");
    }

    const multipart = bucket.resumeMultipartUpload(
      session.object_key,
      session.upload_id
    );

    const uploadedPart = await multipart.uploadPart(
      partNumber,
      data
    );

    return NextResponse.json({
      partNumber: uploadedPart.partNumber,
      etag: uploadedPart.etag,
    });
  } catch (error) {
    if (error instanceof UploadForbiddenError) {
      const errorId = crypto.randomUUID().slice(0, 8);
      console.warn("MOSHI_UPLOAD_AUTHZ", { errorId, reason: error.code, status: 403 });
      return jsonError("Accès refusé à cette session d'upload.", 403, errorId, "upload_session_owner_mismatch");
    }
    const errorId = crypto.randomUUID().slice(0, 8);
    console.error("Erreur partie R2 :", {
      errorId,
      httpStatus: (error as { status?: number; statusCode?: number })?.status ?? (error as { statusCode?: number })?.statusCode ?? null,
      code: (error as { code?: string })?.code ?? null,
      storageResponse: error instanceof Error ? error.message : "Erreur inconnue",
      message: error instanceof Error ? error.message : "Erreur inconnue",
      stack: error instanceof Error ? error.stack : undefined,
    });
    return jsonError("L'envoi est momentanément indisponible, réessaie plus tard", 503, errorId);
  }
}

// DELETE : annuler une session.
export async function DELETE(request: NextRequest) {
  try {
    const user = await authenticate(request);

    if (!user) {
      return unauthorizedUploadResponse(request);
    }

    const sessionId =
      request.nextUrl.searchParams.get("sessionId");

    if (!sessionId || !validUuid(sessionId)) {
      return jsonError("Session invalide.");
    }

    const session = await getSession(sessionId, user.id);

    if (!session) {
      return jsonError("Session introuvable.", 404);
    }

    if (session.status !== "initiated") {
      return NextResponse.json({ success: true });
    }

    const bucket = await getBucket();

    await abortMultipart(bucket, session);

    await markSession(
      session.id,
      user.id,
      "aborted"
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof UploadForbiddenError) {
      const errorId = crypto.randomUUID().slice(0, 8);
      console.warn("MOSHI_UPLOAD_AUTHZ", { errorId, reason: error.code, status: 403 });
      return jsonError("Accès refusé à cette session d'upload.", 403, errorId, "upload_session_owner_mismatch");
    }
    const errorId = crypto.randomUUID().slice(0, 8);
    console.error("Erreur annulation upload :", { errorId, message: error instanceof Error ? error.message : "Erreur inconnue", stack: error instanceof Error ? error.stack : undefined });
    return jsonError("L'envoi est momentanément indisponible, réessaie plus tard", 503, errorId);
  }
}


// OPTIONS : pré-vol CORS explicite et limité à l'origine de l'application.
export async function OPTIONS(request: NextRequest) {
  const requestOrigin = request.headers.get("origin");
  const ownOrigin = new URL(request.url).origin;
  if (requestOrigin && requestOrigin !== ownOrigin) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      "Allow": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin",
      ...(requestOrigin ? { "Access-Control-Allow-Origin": requestOrigin } : {}),
    },
  });
}
