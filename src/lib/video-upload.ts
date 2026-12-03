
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
  uploadedParts?: Array<{ partNumber: number; etag: string }>;
  directUploaded?: boolean;
  completedVideoId?: string;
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
    if (!response.ok && response.status >= 500) {
      console.error("Réponse serveur d'upload illisible :", { status: response.status, error: parseError });
      throw new Error("L'envoi est momentanément indisponible, réessaie plus tard");
    }
    throw new Error(response.ok ? "Réponse du service d'envoi invalide." : "L'envoi est momentanément indisponible, réessaie plus tard");
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Ta session a expiré, reconnecte-toi.");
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
  signal?: AbortSignal,
  reportFailure?: (details: { httpStatus: number; providerCode: string; providerMessage: string; storageResponse: string }) => Promise<string | undefined>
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
    xhr.onload = async () => {
      signal?.removeEventListener("abort", abort);
      if (xhr.status < 200 || xhr.status >= 300) {
        const providerMessage = xhr.responseText
          .match(new RegExp("<Message>([^<]+)</Message>", "i"))?.[1];
        const providerCode = xhr.responseText
          .match(new RegExp("<Code>([^<]+)</Code>", "i"))?.[1];
        let errorId = crypto.randomUUID().slice(0, 8);
        try {
          errorId = await reportFailure?.({
            httpStatus: xhr.status,
            providerCode: providerCode || "",
            providerMessage: providerMessage || "",
            storageResponse: xhr.responseText || "",
          }) || errorId;
        } catch (reportError) {
          console.error("Impossible de transmettre le détail de l'erreur R2 au Worker :", reportError);
        }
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
        console.error("ETag absent après le transfert multipart R2.", { status: xhr.status });
        reject(new Error("L'envoi est momentanément indisponible, réessaie plus tard"));
        return;
      }
      resolve({ etag });
    };
    xhr.onerror = async () => {
      signal?.removeEventListener("abort", abort);
      try {
        const errorId = await reportFailure?.({
          httpStatus: xhr.status || 0,
          providerCode: "NETWORK_OR_CORS_ERROR",
          providerMessage: "XHR network or CORS failure",
          storageResponse: xhr.responseText || "",
        });
        console.error("Erreur réseau/CORS pendant le PUT R2 :", { errorId: errorId || null, status: xhr.status });
      } catch (reportError) {
        console.error("Impossible de transmettre l'erreur réseau R2 au Worker :", reportError);
      }
      reject(new Error("L'envoi est momentanément indisponible, réessaie plus tard"));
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
  getAuthHeaders: () => Promise<Record<string, string>>,
  refreshAuthHeaders: () => Promise<Record<string, string>>,
  signal?: AbortSignal
): Promise<void> {
  const send = async (authHeaders: Record<string, string>): Promise<void> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      xhr.setRequestHeader("Authorization", authHeaders.Authorization);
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
        if (xhr.status === 401) {
          const authError = new Error("AUTH_RETRY_REQUIRED") as Error & { status?: number };
          authError.status = 401;
          reject(authError);
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          console.error("Échec du transfert direct R2 :", {
            status: xhr.status, errorId: data.errorId, response: xhr.responseText,
          });
          reject(new Error(xhr.status >= 500
            ? "L'envoi est momentanément indisponible, réessaie plus tard"
            : (data.error || "Échec de l'envoi vidéo.")));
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

  try {
    await send(await getAuthHeaders());
  } catch (error) {
    if ((error as { status?: number })?.status !== 401) throw error;
    await send(await refreshAuthHeaders());
  }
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
    data: { session: initialSession },
    error: authError,
  } = await supabase.auth.getSession();
  let session = initialSession;

  if (authError || !session?.access_token) {
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !refreshed.session?.access_token) {
      console.error("Session indisponible avant upload :", {
        message: refreshError?.message, status: refreshError?.status, code: refreshError?.code,
      });
      throw new Error("Ta session a expiré, reconnecte-toi.");
    }
    session = refreshed.session;
  }

  // Récupérer le jeton courant avant chaque appel API. Sur iPhone, Safari
  // peut suspendre le rafraîchissement automatique pendant un transfert long.
  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const { data: { session: currentSession }, error: sessionError } =
      await supabase.auth.getSession();

    let activeSession = currentSession;
    if (sessionError || !activeSession?.access_token) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed.session?.access_token) {
        console.error("Renouvellement de session avant upload impossible :", {
          message: refreshError?.message, status: refreshError?.status, code: refreshError?.code,
        });
        throw new Error("Ta session a expiré, reconnecte-toi.");
      }
      activeSession = refreshed.session;
    } else {
      // Renouveler avant expiration, même si l'application est restée ouverte longtemps.
      const expiresAt = Number(activeSession.expires_at || 0);
      const expiresSoon = !expiresAt || expiresAt * 1000 <= Date.now() + 90_000;
      if (expiresSoon) {
        const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
        if (refreshError || !refreshed.session?.access_token) {
          console.error("Renouvellement de session avant upload impossible :", {
            message: refreshError?.message, status: refreshError?.status, code: refreshError?.code,
          });
          throw new Error("Ta session a expiré, reconnecte-toi.");
        }
        activeSession = refreshed.session;
      }
    }

    return {
      Authorization: `Bearer ${activeSession.access_token}`,
    };
  };

  const refreshAuthHeaders = async (): Promise<Record<string, string>> => {
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session?.access_token) {
      console.error("Renouvellement de session après 401 impossible :", {
        message: error?.message, status: error?.status, code: error?.code,
      });
      throw new Error("Ta session a expiré, reconnecte-toi.");
    }
    return { Authorization: `Bearer ${data.session.access_token}` };
  };

  // Chaque appel API prend le jeton courant. Un 401 déclenche exactement
  // un renouvellement forcé et une seule nouvelle tentative de la requête.
  const authenticatedFetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers || {});
    const current = await getAuthHeaders();
    headers.set("Authorization", current.Authorization);
    const response = await fetch(input, { ...init, headers });
    if (response.status !== 401) return response;
    const refreshed = await refreshAuthHeaders();
    const retryHeaders = new Headers(init.headers || {});
    retryHeaders.set("Authorization", refreshed.Authorization);
    return fetch(input, { ...init, headers: retryHeaders });
  };

  let sessionId: string | null = null;
  let finalizationStarted = false;
  const resumeKey = `moshi-video-upload:${session.user.id}:${file.name}:${file.size}:${file.lastModified}`;
  let resumed: ApiResponse | null = null;

  try {
    onStatus?.("preparing");
    onProgress?.(0);

    // 1. Reprendre une session existante si le même fichier avait déjà commencé à être envoyé.
    try {
      const savedSessionId = localStorage.getItem(resumeKey);
      if (savedSessionId) {
        const resumeResponse = await authenticatedFetch(API_URL, {
          method: "POST",
          headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({ action: "resume", sessionId: savedSessionId, fileName: file.name, fileSize: file.size, mimeType: file.type }),
        });
        const resumedResponse = await readResponse(resumeResponse);
        if (resumedResponse.completedVideoId) {
          localStorage.removeItem(resumeKey);
          onProgress?.(100);
          return resumedResponse.completedVideoId;
        }
        if (resumedResponse.sessionId) {
          resumed = resumedResponse;
          sessionId = resumedResponse.sessionId;
        }
      }
    } catch (resumeError) {
      if (resumeError instanceof Error && resumeError.message.includes("session a expiré")) throw resumeError;
      console.warn("La session précédente ne peut pas être reprise; une nouvelle sera créée.", resumeError);
      localStorage.removeItem(resumeKey);
    }

    let created: ApiResponse;
    if (!resumed) {
      const createResponse = await authenticatedFetch(API_URL, {
        method: "POST",
        headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({ action: "create", fileName: file.name, fileSize: file.size, mimeType: file.type, durationSeconds }),
      });
      created = await readResponse(createResponse);
      if (!created.sessionId || !created.partSize) throw new Error("La réponse du serveur est incomplète.");
      sessionId = created.sessionId;
      try { localStorage.setItem(resumeKey, sessionId); } catch (storageError) {
        console.warn("Impossible de mémoriser la session d'envoi sur cet appareil.", storageError);
      }
    } else {
      created = resumed;
    }

    if (!created.sessionId || !created.partSize) throw new Error("La réponse du serveur est incomplète.");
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
      if (!resumed?.directUploaded) {
        await uploadDirect(
          `${API_URL}?sessionId=${encodeURIComponent(sessionId)}&partNumber=1`,
          file,
          (loaded, total) => onProgress?.(Math.min(90, Math.round((loaded / total) * 90))),
          getAuthHeaders,
          refreshAuthHeaders,
          signal
        );
      }
      completedBytes = file.size;
      onProgress?.(90);
    }

    const restoredParts = resumed?.uploadedParts || [];
    for (let index = 0; uploadMode === "multipart" && index < totalParts; index++) {
      if (signal?.aborted) throw new DOMException("Envoi annulé.", "AbortError");
      const partNumber = index + 1;
      const start = index * PART_SIZE;
      const end = Math.min(start + PART_SIZE, file.size);
      const chunk = file.slice(start, end);
      const restoredPart = restoredParts.find((part) => part.partNumber === partNumber);
      if (restoredPart?.etag) {
        uploadedParts.push(restoredPart);
        completedBytes += chunk.size;
        onProgress?.(Math.min(90, Math.round((completedBytes / file.size) * 90)));
        continue;
      }
      let partResult: ApiResponse | null = null;
      let lastError: unknown;

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const signResponse = await authenticatedFetch(API_URL, {
            method: "POST",
            headers: {
              ...(await getAuthHeaders()),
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
            (loaded) => onProgress?.(Math.min(90, Math.round(((completedBytes + loaded) / file.size) * 90))),
            signal,
            async (details) => {
              const reportResponse = await authenticatedFetch(API_URL, {
                method: "POST",
                headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reportPartError", sessionId, partNumber, ...details }),
              });
              const report = await reportResponse.json().catch(() => null) as ApiResponse | null;
              return report?.errorId;
            }
          );
          const recordedResponse = await authenticatedFetch(API_URL, {
            method: "POST",
            headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
            body: JSON.stringify({ action: "recordPart", sessionId, partNumber, etag: partResult.etag }),
          });
          await readResponse(recordedResponse);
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

    const completeResponse = await authenticatedFetch(API_URL, {
      method: "POST",
      headers: {
        ...(await getAuthHeaders()),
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
    try { localStorage.removeItem(resumeKey); } catch { /* stockage local indisponible */ }

    return completed.videoId;
  } catch (error) {
    // Après une session révoquée/expirée, forcer une nouvelle session d'upload
    // au prochain essai au lieu de rejouer la même demande de reprise.
    if (error instanceof Error && error.message.toLowerCase().includes("session a expiré")) {
      try { localStorage.removeItem(resumeKey); } catch { /* stockage local indisponible */ }
    }
    // Une erreur réseau conserve la session pour permettre la reprise.
    // Seule une annulation explicite supprime la session et le multipart.
    if (sessionId && error instanceof DOMException && error.name === "AbortError" && !finalizationStarted) {
      try {
        const cleanupResponse = await authenticatedFetch(`${API_URL}?sessionId=${encodeURIComponent(sessionId)}`, { method: "DELETE", headers: await getAuthHeaders() });
        if (!cleanupResponse.ok) console.error("Échec de nettoyage de session après annulation :", cleanupResponse.status);
        localStorage.removeItem(resumeKey);
      } catch (cleanupError) {
        console.error("Nettoyage de la session vidéo après annulation impossible :", cleanupError);
      }
    } else if (sessionId) {
      console.warn("Session vidéo conservée pour reprise :", { sessionId, fileName: file.name, fileSize: file.size });
    }

    if (error instanceof TypeError) {
      console.error("Connexion réseau interrompue pendant l'upload :", error);
      throw new Error("L'envoi est momentanément indisponible, réessaie plus tard");
    }
    throw error;
  }
}
