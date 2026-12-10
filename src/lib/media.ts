
import { createClient } from "@/lib/supabase/client";

export type MediaCategory = "avatars" | "stories" | "products" | "seller-applications" | "live-covers";

export interface UploadedMedia {
  key: string;
  url: string;
}

async function getAccessToken(): Promise<string> {
  const supabase = createClient();

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) throw error;
  if (!session?.access_token) {
    throw new Error("Session expirée. Reconnecte-toi.");
  }

  return session.access_token;
}

export async function uploadMoshiMedia(
  file: File,
  category: MediaCategory,
  onProgress?: (progress: number) => void
): Promise<UploadedMedia> {
  const token = await getAccessToken();
  const formData = new FormData();
  formData.append("file", file);
  formData.append("category", category);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onerror = () => reject(new Error("Connexion interrompue pendant l'envoi."));
    xhr.onabort = () => reject(new Error("Envoi annulé."));
    xhr.onload = () => {
      let result: { error?: string; key?: string; url?: string } | null = null;
      try { result = JSON.parse(xhr.responseText); } catch { /* réponse invalide */ }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(result?.error || `Échec de l'envoi (HTTP ${xhr.status}).`));
        return;
      }
      if (!result?.key || !result?.url) {
        reject(new Error("Réponse de stockage invalide."));
        return;
      }
      onProgress?.(100);
      resolve({ key: result.key, url: result.url });
    };
    xhr.send(formData);
  });
}

export async function deleteMoshiMedia(key: string): Promise<void> {
  const token = await getAccessToken();

  const response = await fetch(
    `/api/media?key=${encodeURIComponent(key)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      result?.error || "Impossible de supprimer le fichier."
    );
  }
}
