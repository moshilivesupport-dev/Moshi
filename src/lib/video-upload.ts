
import type { SupabaseClient } from "@supabase/supabase-js";

type UploadOptions = {
  supabase: SupabaseClient;
  file: File;
  durationSeconds: number;
  caption?: string;
  thumbnailDataUrl?: string | null;
  onProgress?: (progress: number) => void;
  onStatus?: (status: "preparing" | "uploading" | "processing") => void;
  signal?: AbortSignal;
  visibility?: "public" | "followers" | "private";
  allowComments?: boolean;
  allowShare?: boolean;
  allowDownload?: boolean;
  soundId?: string | null;
};

type ApiResponse = {
  error?: string;
  sessionId?: string;
  partSize?: number;
  expectedParts?: number;
  etag?: string;
  videoId?: string;
  success?: boolean;
  errorId?: string;
  uploadUrl?: string;
  uploadMode?: "direct" | "multipart";
};

const API_URL = "/api/videos/upload";
const MAX_FILE_SIZE = 500 * 1024 * 1024;
const MAX_DURATION = 45;
const PART_SIZE = 8 * 1024 * 1024;
const DIRECT_UPLOAD_MAX_SIZE = 50 * 1024 * 1024;

async function readResponse(response: Response): Promise<ApiResponse> {
  let data: ApiResponse;
  try {
    data = (await response.json()) as ApiResponse;
  } catch (parseError) {
    console.error("Réponse JSON d'upload illisible :", parseError);
    throw new Error(
      response.ok
        ? "Réponse du service d'envoi invalide."
        : `Le service d'envoi a répondu avec une erreur (${response.status}).`
    );
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Session expirée, reconnecte-toi.");
    }
    if (response.status >= 500) {
      console.error("Échec serveur de l'envoi vidéo :", { status: response.status, errorId: data?.errorId });
      throw new Error("L'envoi est momentanément indisponible, réessaie plus tard");
    }
    throw new Error(data?.error || `Erreur serveur (${response.status}).`);
  }

  return data;
}

async function uploadPart(
  url: string,
  chunk: Blob,
  onProgress: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    const abort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new DOMException("Envoi annulé.", "AbortError"));
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });

    xhr.upload.onprogress = (event: ProgressEvent) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    xhr.onload = () => {
      signal?.removeEventListener("abort", abort);
      if (xhr.status < 200 || xhr.status >= 300) {
        const providerMessage = xhr.responseText
          .match(new RegExp("<Message>([^<]+)</Message>", "i"))?.[1];
        const providerCode = xhr.responseText
          .match(new RegExp("<Code>([^<]+)</Code>", "i"))?.[1];
        const detail = [providerCode, providerMessage].filter(Boolean).join(" — ");
        const errorId = crypto.randomUUID().slice(0, 8);
        console.error("Erreur directe Cloudflare R2 :", {
          errorId,
          status: xhr.status,
          code: providerCode,
          message: providerMessage,
          response: xhr.responseText,
        });
        reject(new Error("L'envoi est momentanément indisponible, réessaie plus tard"));
        return;
      }
      const etag = xhr.getResponseHeader("ETag")?.replace(/^"|"$/g, "");
      if (!etag) {
        reject(new Error("R2 n'a pas confirmé la partie envoyée (ETag absent)."));
        return;
      }
      resolve({ etag });
    };
    xhr.onerror = () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("Connexion interrompue, réessayer."));
    };
    xhr.onabort = () => {
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("Envoi annulé.", "AbortError"));
    };
    xhr.send(chunk);
  });
}

async function uploadDirect(
  url: string,
  file: File,
  onProgress: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    const abort = () => xhr.abort();
    if (signal?.aborted) {
      reject(new DOMException("Envoi annulé.", "AbortError"));
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    xhr.onload = () => {
      signal?.removeEventListener("abort", abort);
      let data: ApiResponse = {};
      try { data = JSON.parse(xhr.responseText) as ApiResponse; } catch { /* réponse non JSON */ }
      if (xhr.status < 200 || xhr.status >= 300) {
        console.error("Échec du transfert direct R2 :", { status: xhr.status, errorId: data.errorId, response: xhr.responseText });
        reject(new Error(xhr.status >= 500 ? "L'envoi est momentanément indisponible, réessaie plus tard" : (data.error || "Échec de l'envoi vidéo.")));
        return;
      }
      resolve();
    };
    xhr.onerror = () => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("L'envoi est momentanément indisponible, réessaie plus tard"));
    };
    xhr.onabort = () => {
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("Envoi annulé.", "AbortError"));
    };
    xhr.send(file);
  });
}

async function createThumbnailDataUrl(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = objectUrl;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("Miniature vidéo indisponible."));
      window.setTimeout(() => reject(new Error("Délai de création de miniature dépassé.")), 10000);
    });
    const target = Math.min(1, Math.max(0, video.duration - 0.1));
    if (target > 0) {
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        video.onerror = () => reject(new Error("Image vidéo indisponible."));
        video.currentTime = target;
      });
    }
    if (!video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = Math.max(1, Math.round(360 * video.videoHeight / video.videoWidth));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78);
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadVideoToR2({
  supabase,
  file,
  durationSeconds,
  caption = "",
  thumbnailDataUrl,
  onProgress,
  onStatus,
  signal,
  visibility = "public",
  allowComments = true,
  allowShare = true,
  allowDownload = false,
  soundId = null,
}: UploadOptions): Promise<string> {
  if (!file || file.size <= 0 || file.size > MAX_FILE_SIZE) {
    throw new Error("Vidéo trop lourde (max 500 Mo).");
  }

  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    durationSeconds > MAX_DURATION
  ) {
    throw new Error("La vidéo ne doit pas dépasser 45 secondes.");
  }

  const allowedTypes = [
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "video/x-m4v",
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Format non pris en charge.");
  }

  const {
    data: { session },
    error: authError,
  } = await supabase.auth.getSession();

  if (authError || !session?.access_token) {
    throw new Error("Session expirée. Reconnecte-toi.");
  }

  const headers = {
    Authorization: `Bearer ${session.access_token}`,
  };

  let sessionId: string | null = null;
  let finalizationStarted = false;

  try {
    onStatus?.("preparing");
    onProgress?.(0);

    // 1. Créer la session R2.
    const createResponse = await fetch(API_URL, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      signal,
      body: JSON.stringify({
        action: "create",
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        durationSeconds,
      }),
    });

    const created = await readResponse(createResponse);

    if (!created.sessionId || !created.partSize) {
      throw new Error("La réponse du serveur est incomplète.");
    }

    sessionId = created.sessionId;

    if (created.partSize !== PART_SIZE) {
      throw new Error("Taille de transfert incompatible avec le serveur.");
    }

    const uploadMode = created.uploadMode || (file.size <= DIRECT_UPLOAD_MAX_SIZE ? "direct" : "multipart");
    const totalParts = uploadMode === "direct" ? 1 : Math.ceil(file.size / PART_SIZE);

    if (created.expectedParts !== undefined && created.expectedParts !== totalParts) {
      throw new Error("Le nombre de parties annoncé est incorrect.");
    }

    // 2. Envoyer le fichier directement par binding R2 ou par multipart signé.
    onStatus?.("uploading");
    const uploadedParts: Array<{ partNumber: number; etag: string }> = [];
    let completedBytes = 0;

    if (uploadMode === "direct") {
      await uploadDirect(
        `${API_URL}?sessionId=${encodeURIComponent(sessionId)}&partNumber=1`,
        file,
        (loaded, total) => onProgress?.(Math.min(90, Math.round((loaded / total) * 90))),
        signal
      );
      completedBytes = file.size;
      onProgress?.(90);
    }

    for (let index = 0; uploadMode === "multipart" && index < totalParts; index++) {
      if (signal?.aborted) throw new DOMException("Envoi annulé.", "AbortError");
      const partNumber = index + 1;
      const start = index * PART_SIZE;
      const end = Math.min(start + PART_SIZE, file.size);
      const chunk = file.slice(start, end);
      let partResult: ApiResponse | null = null;
      let lastError: unknown;

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const signResponse = await fetch(API_URL, {
            method: "POST",
            headers: {
              ...headers,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              action: "signPart",
              sessionId,
              partNumber,
            }),
          });
          const signed = await readResponse(signResponse);
          if (!signed.uploadUrl) {
            throw new Error("R2 n'a pas fourni d'URL d'envoi temporaire.");
          }
          partResult = await uploadPart(
            signed.uploadUrl,
            chunk,
            (loaded) => {
              const percent = Math.round(
                ((completedBytes + loaded) / file.size) * 90
              );
              onProgress?.(Math.min(90, percent));
            },
            signal
          );
          break;
        } catch (partError) {
          lastError = partError;
          if (signal?.aborted || (partError instanceof DOMException && partError.name === "AbortError")) {
            throw partError;
          }
          if (attempt === 3) throw partError;
          await new Promise((resolve) => window.setTimeout(resolve, 500 * attempt));
        }
      }

      if (!partResult?.etag) {
        throw lastError instanceof Error
          ? lastError
          : new Error(`La partie ${partNumber} n'a pas été confirmée.`);
      }

      uploadedParts.push({ partNumber, etag: partResult.etag });
      completedBytes += chunk.size;
      onProgress?.(Math.min(90, Math.round((completedBytes / file.size) * 90)));
    }

    if (signal?.aborted) throw new DOMException("Envoi annulé.", "AbortError");

    // 3. Finaliser l'upload et enregistrer la vidéo.
    onStatus?.("processing");
    finalizationStarted = true;

    const completeResponse = await fetch(API_URL, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "complete",
        sessionId,
        parts: uploadedParts,
        caption: caption.trim().slice(0, 2200),
        durationSeconds,
        visibility,
        allowComments,
        allowShare,
        allowDownload,
        soundId,
        thumbnailDataUrl: thumbnailDataUrl || await createThumbnailDataUrl(file),
      }),
    });

    const completed = await readResponse(completeResponse);

    if (!completed.videoId) {
      throw new Error("La vidéo n'a pas été enregistrée.");
    }

    onProgress?.(100);

    return completed.videoId;
  } catch (error) {
    // Si le transfert a échoué avant la finalisation,
    // on annule le multipart R2 pour éviter les fichiers incomplets.
    if (sessionId && !finalizationStarted) {
      try {
        const cleanupResponse = await fetch(
          `${API_URL}?sessionId=${encodeURIComponent(sessionId)}`,
          {
            method: "DELETE",
            headers,
          }
        );
        if (!cleanupResponse.ok) {
          const cleanupBody = await cleanupResponse.json().catch((parseError) => {
            console.error("Réponse de nettoyage upload illisible :", parseError);
            return null;
          });
          throw new Error(
            cleanupBody?.error || `Annulation de l'envoi impossible (${cleanupResponse.status}).`
          );
        }
      } catch (cleanupError) {
        console.error("Nettoyage de la session vidéo après échec impossible :", cleanupError);
      }
    }

    if (error instanceof TypeError) {
      console.error("Connexion réseau interrompue pendant l'upload :", error);
      throw new Error("Connexion interrompue, réessayer.");
    }
    throw error;
  }
}
