
import type { SupabaseClient } from "@supabase/supabase-js";

type UploadOptions = {
  supabase: SupabaseClient;
  file: File;
  durationSeconds: number;
  caption: string;
  onProgress?: (progress: number) => void;
};

export async function uploadVideoToR2({
  supabase,
  file,
  durationSeconds,
  caption,
  onProgress,
}: UploadOptions): Promise<string> {
  if (durationSeconds <= 0 || durationSeconds > 45) {
    throw new Error("La vidéo ne doit pas dépasser 45 secondes.");
  }

  if (file.size <= 0 || file.size > 500 * 1024 * 1024) {
    throw new Error("La vidéo doit faire au maximum 500 Mo.");
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !session?.access_token) {
    throw new Error("Ta session a expiré. Reconnecte-toi.");
  }

  const headers = {
    Authorization: `Bearer ${session.access_token}`,
  };

  const api = "/api/videos/upload";
  let sessionId: string | null = null;
  const partSize = 8 * 1024 * 1024;

  try {
    const createResponse = await fetch(api, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "create",
        fileSize: file.size,
        mimeType: file.type,
        durationSeconds,
      }),
    });

    const created = await createResponse.json();

    if (!createResponse.ok) {
      throw new Error(created.error || "Impossible de préparer l'envoi.");
    }

    sessionId = created.sessionId;

    if (!sessionId || created.partSize !== partSize) {
      throw new Error("Réponse de préparation invalide.");
    }

    const parts: { partNumber: number; etag: string }[] = [];
    const totalParts = Math.ceil(file.size / partSize);

    for (let index = 0; index < totalParts; index++) {
      const partNumber = index + 1;
      const start = index * partSize;
      const end = Math.min(start + partSize, file.size);
      const chunk = file.slice(start, end);

      const response = await fetch(
        `${api}?sessionId=${encodeURIComponent(sessionId)}&partNumber=${partNumber}`,
        {
          method: "PUT",
          headers,
          body: chunk,
        }
      );

      const result = await response.json();

      if (!response.ok || !result.etag) {
        throw new Error(
          result.error || `Échec de l'envoi de la partie ${partNumber}.`
        );
      }

      parts.push({
        partNumber,
        etag: result.etag,
      });

      onProgress?.(
        Math.min(90, Math.round((parts.length / totalParts) * 90))
      );
    }

    const completeResponse = await fetch(api, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "complete",
        sessionId,
        parts,
        caption,
        durationSeconds,
      }),
    });

    const completed = await completeResponse.json();

    if (!completeResponse.ok || !completed.videoId) {
      throw new Error(
        completed.error || "Impossible de finaliser la publication."
      );
    }

    onProgress?.(100);
    return completed.videoId;
  } catch (error) {
    // On ne supprime pas une session après une tentative de finalisation :
    // elle peut déjà contenir un fichier complet dans R2.
    if (sessionId) {
      // Laisser la session disponible pour une éventuelle reprise.
    }

    throw error;
  }
}
