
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
  forceNewSession?: boolean;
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
  reason?: string;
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
      const errorId = response.headers.get("x-moshi-error-id");
      console.error("Réponse serveur d'upload illisible :", { status: response.status, errorId });
      throw new Error(`Service d'envoi indisponible (réf. ${errorId || "non disponible"}).`);
    }
    throw new Error(response.ok ? "Réponse du service d'envoi invalide." : "L'envoi est momentanément indisponible, réessaie plus tard");
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(`Session expirée, reconnecte-toi (réf. ${data?.errorId || response.headers.get("x-moshi-error-id") || "non disponible"}).`);
    }
    if (response.status === 413) {
      throw new Error(`Vidéo trop lourde (max 500 Mo) (réf. ${data?.errorId || response.headers.get("x-moshi-error-id") || "non disponible"}).`);
    }
    if (response.status >= 500) {
      console.error("Échec serveur de l'envoi vidéo :", { status: response.status, errorId: data?.errorId, reason: data?.reason });
      throw new Error(`Service d'envoi indisponible (réf. ${data?.errorId || response.headers.get("x-moshi-error-id") || "non disponible"}).`);
    }
    throw new Error(`${data?.error || `Erreur serveur (${response.status})`} (réf. ${data?.errorId || response.headers.get("x-moshi-error-id") || "non disponible"}).`);
  }

  return data;
}

async function uploadDirect(
  url: string,
  file: Blob,
  onProgress: (loaded: number, total: number) => void,
  getAuthHeaders: () => Promise<Record<string, string>>,
  refreshAuthHeaders: () => Promise<Record<string, string>>,
  signal?: AbortSignal
): Promise<ApiResponse> {
  const send = async (authHeaders: Record<string, string>): Promise<ApiResponse> =>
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
          const authError = new Error("AUTH_RETRY_REQUIRED") as Error & { status?: number; errorId?: string };
          authError.status = 401;
          authError.errorId = data.errorId;
          reject(authError);
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          console.error("Échec du transfert vidéo via Worker :", {
            status: xhr.status, errorId: data.errorId, reason: data.reason,
          });
          const message = xhr.status === 413
            ? `Vidéo trop lourde (max 500 Mo) (réf. ${data.errorId || "non disponible"}).`
            : xhr.status >= 500
              ? `Service d'envoi indisponible (réf. ${data.errorId || "non disponible"}).`
              : (data.error || `Échec de l'envoi vidéo (HTTP ${xhr.status}).`);
          reject(new Error(message));
          return;
        }
        resolve(data);
      };
      xhr.onerror = () => {
        signal?.removeEventListener("abort", abort);
        reject(new Error("Connexion interrompue, réessaie."));
      };
      xhr.onabort = () => {
        signal?.removeEventListener("abort", abort);
        reject(new DOMException("Envoi annulé.", "AbortError"));
      };
      xhr.send(file);
    });

  try {
    return await send(await getAuthHeaders());
  } catch (error) {
    if ((error as { status?: number })?.status !== 401) throw error;
    try {
      return await send(await refreshAuthHeaders());
    } catch (retryError) {
      if ((retryError as { status?: number })?.status === 401) {
        const reference = (retryError as { errorId?: string }).errorId || (error as { errorId?: string }).errorId || "non disponible";
        throw new Error(`Session expirée, reconnecte-toi (réf. ${reference}).`);
      }
      throw retryError;
    }
  }
}
async function waitForThumbnailVideoEvent(
  video: HTMLVideoElement,
  events: string[],
  timeoutMs: number,
  stage: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeout);
      events.forEach((eventName) => video.removeEventListener(eventName, onReady));
      video.removeEventListener("error", onError);
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const onReady = () => finish(resolve);
    const onError = () => {
      const code = video.error?.code ?? "inconnu";
      finish(() => reject(new Error(`Miniature vidéo indisponible (étape ${stage}, code média ${code}).`)));
    };
    const timeout = window.setTimeout(() => {
      const diagnostic = {
        stage,
        readyState: video.readyState,
        networkState: video.networkState,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        mediaErrorCode: video.error?.code ?? null,
      };
      console.warn("MOSHI_THUMBNAIL_TIMEOUT", diagnostic);
      finish(() => reject(new Error(
        `Délai de création de miniature dépassé (étape ${stage}, readyState ${video.readyState}).`
      )));
    }, timeoutMs);
    events.forEach((eventName) => video.addEventListener(eventName, onReady));
    video.addEventListener("error", onError);
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onReady();
  });
}

async function createThumbnailDataUrl(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.preload = "auto";
  try {
    // Safari iOS peut manquer loadeddata si les écouteurs sont installés après src.
    const frameReady = waitForThumbnailVideoEvent(
      video,
      ["loadeddata", "canplay"],
      30000,
      "decode_frame"
    );
    video.src = objectUrl;
    video.load();
    void video.play().catch(() => undefined);
    await frameReady;

    if (!video.videoWidth || !video.videoHeight) return null;
    const target = Math.min(1, Math.max(0, video.duration - 0.1));
    if (target > 0 && Math.abs(video.currentTime - target) > 0.05) {
      const seeked = waitForThumbnailVideoEvent(video, ["seeked"], 15000, "seek_frame");
      video.currentTime = target;
      await seeked;
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitForThumbnailVideoEvent(video, ["loadeddata", "canplay"], 10000, "frame_ready_after_seek");
    }
    if (!video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = Math.max(1, Math.round(360 * video.videoHeight / video.videoWidth));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78);
  } catch (error) {
    console.error("MOSHI_THUMBNAIL_GENERATION_FAILED", {
      name: error instanceof Error ? error.name : "UnknownError",
      message: error instanceof Error ? error.message : String(error),
      readyState: video.readyState,
      networkState: video.networkState,
      videoWidth: video.videoWidth,
      videoHeight: video.videoHeight,
      mediaErrorCode: video.error?.code ?? null,
      fileType: file.type,
      fileSize: file.size,
    });
    throw error;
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
  forceNewSession = false,
}: UploadOptions): Promise<string> {
  if (!file || file.size <= 0 || file.size > MAX_FILE_SIZE) {
    throw new Error("Vidéo trop lourde (max 500 Mo).");
  }

  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    durationSeconds > MAX_DURATION
  ) {
    throw new Error("La vidéo ne doit pas dépasser 45 secondes avant la migration 011.");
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
    if (forceNewSession) {
      const previousSessionId = localStorage.getItem(resumeKey);
      localStorage.removeItem(resumeKey);
      if (previousSessionId) {
        try {
          await authenticatedFetch(`${API_URL}?sessionId=${encodeURIComponent(previousSessionId)}`, {
            method: "DELETE",
            signal,
          });
        } catch (cleanupError) {
          console.warn("Nettoyage de l'ancienne session avant nouvel essai impossible :", cleanupError);
        }
      }
    }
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
          // Chaque morceau passe par le Worker et son binding R2 : aucun secret S3
          // ni CORS inter-domaines n'est nécessaire pour écrire dans le bucket.
          partResult = await uploadDirect(
            `${API_URL}?sessionId=${encodeURIComponent(sessionId)}&partNumber=${partNumber}`,
            chunk,
            (loaded) => onProgress?.(Math.min(90, Math.round(((completedBytes + loaded) / file.size) * 90))),
            getAuthHeaders,
            refreshAuthHeaders,
            signal
          );
          if (!partResult.etag) throw new Error(`R2 n'a pas confirmé la partie ${partNumber}.`);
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
