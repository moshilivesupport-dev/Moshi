
"use client";

import {
  useState,
  useRef,
  useEffect,
  useMemo,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  UploadCloud,
  X,
  Loader2,
  Hash,
  CheckCircle2,
  Clock3,
  Play,
  ImagePlus,
  Music,
} from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { uploadVideoToR2 } from "@/lib/video-upload";

const POPULAR_HASHTAGS = [
  "Moshi",
  "Togo",
  "Afrique",
  "Musique",
  "Danse",
  "Humour",
  "Tendance",
  "Fashion",
  "Sport",
  "Lifestyle",
];

const MAX_FILE_SIZE = 500 * 1024 * 1024;
const MAX_DURATION = 180;

const ALLOWED_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
];

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[\p{L}\p{N}_]+/gu) || [];

  return [
    ...new Set(
      matches.map((tag) => tag.slice(1).toLocaleLowerCase())
    ),
  ];
}

function getVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    let finished = false;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const finish = (callback: () => void) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      cleanup();
      callback();
    };

    const timeout = window.setTimeout(() => {
      finish(() =>
        reject(
          new Error(
            "Impossible de lire les informations de cette vidéo."
          )
        )
      );
    }, 15000);

    video.preload = "metadata";

    video.onloadedmetadata = () => {
      const duration = video.duration;

      if (!Number.isFinite(duration) || duration <= 0) {
        finish(() =>
          reject(new Error("Durée vidéo invalide."))
        );
        return;
      }

      finish(() => resolve(duration));
    };

    video.onerror = () => {
      finish(() =>
        reject(
          new Error(
            "Impossible de lire cette vidéo. Vérifie son format."
          )
        )
      );
    };

    video.src = objectUrl;
  });
}

async function waitForVideoEvent(
  video: HTMLVideoElement,
  readyEvents: string[],
  timeoutMs: number,
  stage: string
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeout);
      readyEvents.forEach((eventName) => video.removeEventListener(eventName, onReady));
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
      const mediaError = video.error;
      finish(() => reject(new Error(
        `Lecture vidéo impossible (étape ${stage}, code média ${mediaError?.code ?? "inconnu"}).`
      )));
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

    readyEvents.forEach((eventName) => video.addEventListener(eventName, onReady));
    video.addEventListener("error", onError);
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onReady();
  });
}

async function extractVideoFrame(file: File, second: number): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.preload = "auto";

  try {
    // Installer les écouteurs AVANT src/load évite de manquer un événement sur Safari iOS.
    const frameReady = waitForVideoEvent(
      video,
      ["loadeddata", "canplay"],
      30000,
      "decode_frame"
    );
    video.src = objectUrl;
    video.load();

    // Sur iOS, une lecture muette inline aide parfois Safari à décoder la première image.
    void video.play().catch(() => undefined);
    await frameReady;

    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("La vidéo ne fournit aucune image décodable.");
    }

    const target = Math.min(Math.max(second, 0), Math.max(0, video.duration - 0.1));
    if (target > 0 && Math.abs(video.currentTime - target) > 0.05) {
      const seeked = waitForVideoEvent(video, ["seeked"], 15000, "seek_frame");
      video.currentTime = target;
      await seeked;
    }

    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitForVideoEvent(video, ["loadeddata", "canplay"], 10000, "frame_ready_after_seek");
    }

    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = Math.max(1, Math.round(360 * (video.videoHeight / video.videoWidth)));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas indisponible");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.78);
  } catch (error) {
    console.error("MOSHI_THUMBNAIL_EXTRACTION_FAILED", {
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

type CreateDraft = {
  file: File;
  caption: string;
  visibility: "public" | "followers" | "private";
  allowComments: boolean;
  allowShare: boolean;
  allowDownload: boolean;
  soundId: string;
  thumbnailUrl: string | null;
  duration: number;
  coverSecond: number;
};

const CREATE_DRAFT_DB = "moshi-create-video-draft";
const CREATE_DRAFT_STORE = "drafts";

function openCreateDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CREATE_DRAFT_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(CREATE_DRAFT_STORE)) {
        request.result.createObjectStore(CREATE_DRAFT_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB indisponible."));
  });
}

async function saveCreateDraft(draft: CreateDraft): Promise<void> {
  const db = await openCreateDraftDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(CREATE_DRAFT_STORE, "readwrite");
    transaction.objectStore(CREATE_DRAFT_STORE).put(draft, "current");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Sauvegarde du brouillon impossible."));
    transaction.onabort = () => reject(transaction.error || new Error("Sauvegarde du brouillon annulée."));
  });
  db.close();
}

async function readCreateDraft(): Promise<CreateDraft | null> {
  const db = await openCreateDraftDb();
  const draft = await new Promise<CreateDraft | null>((resolve, reject) => {
    const request = db.transaction(CREATE_DRAFT_STORE, "readonly").objectStore(CREATE_DRAFT_STORE).get("current");
    request.onsuccess = () => resolve((request.result as CreateDraft | undefined) || null);
    request.onerror = () => reject(request.error || new Error("Lecture du brouillon impossible."));
  });
  db.close();
  return draft;
}

async function clearCreateDraft(): Promise<void> {
  const db = await openCreateDraftDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(CREATE_DRAFT_STORE, "readwrite");
    transaction.objectStore(CREATE_DRAFT_STORE).delete("current");
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Suppression du brouillon impossible."));
  });
  db.close();
}

export default function CreatePageContent() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [canAddProducts, setCanAddProducts] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [thumbnailError, setThumbnailError] = useState(false);
  const [coverSecond, setCoverSecond] = useState(1);
  const [visibility, setVisibility] = useState<"public" | "followers" | "private">("public");
  const [allowComments, setAllowComments] = useState(true);
  const [allowShare, setAllowShare] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);
  const [sounds, setSounds] = useState<Array<{ id: string; title: string; artist: string | null }>>([]);
  const [soundId, setSoundId] = useState("");
  const [soundLoading, setSoundLoading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "preparing" | "uploading" | "processing">("idle");
  const [duration, setDuration] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const errorReference = error?.match(/\(réf\.\s*([^)]+)\)/i)?.[1] ?? null;
  const errorWithoutReference = error?.replace(/\s*\(réf\.[^)]+\)/i, "").trim() ?? null;

  const hashtags = useMemo(
    () => extractHashtags(caption),
    [caption]
  );

  // Restaurer le brouillon après reconnexion, y compris le fichier vidéo sélectionné.
  useEffect(() => {
    let cancelled = false;
    void readCreateDraft().then((draft) => {
      if (cancelled || !draft) return;
      setFile(draft.file);
      setPreviewUrl(URL.createObjectURL(draft.file));
      setCaption(draft.caption);
      setVisibility(draft.visibility);
      setAllowComments(draft.allowComments);
      setAllowShare(draft.allowShare);
      setAllowDownload(draft.allowDownload);
      setSoundId(draft.soundId);
      setThumbnailUrl(draft.thumbnailUrl);
      setDuration(draft.duration);
      setCoverSecond(draft.coverSecond);
      setError("Ton brouillon a été restauré. Tu peux reprendre la publication.");
    }).catch((restoreError) => {
      console.error("Restauration du brouillon vidéo impossible :", restoreError);
    });
    return () => { cancelled = true; };
  }, []);

  // La galerie s'ouvre uniquement à la demande de l'utilisateur.
  useEffect(() => {
    let cancelled = false;
    const loadSounds = async () => {
      setSoundLoading(true);
      const { data, error: soundsError } = await supabase
        .from("sounds")
        .select("id,title,artist")
        .order("usage_count", { ascending: false })
        .limit(30);
      if (soundsError) {
        console.error("Chargement des sons disponibles impossible :", soundsError);
      } else if (!cancelled) {
        const requestedSoundId = new URLSearchParams(window.location.search).get("soundId");
        let availableSounds = data ?? [];
        if (requestedSoundId && !availableSounds.some(sound => sound.id === requestedSoundId)) {
          const { data: requestedSound, error: requestedSoundError } = await supabase
            .from("sounds")
            .select("id,title,artist")
            .eq("id", requestedSoundId)
            .maybeSingle();
          if (requestedSoundError) {
            console.error("Chargement du son demandé impossible :", requestedSoundError);
          } else if (requestedSound) {
            availableSounds = [requestedSound, ...availableSounds];
          }
        }
        if (!cancelled) {
          setSounds(availableSounds);
          if (requestedSoundId && availableSounds.some(sound => sound.id === requestedSoundId)) {
            setSoundId(requestedSoundId);
          }
        }
      }
      if (!cancelled) setSoundLoading(false);
    };
    void loadSounds();
    return () => { cancelled = true; };
  }, [supabase]);

  // Vérifier la session utilisateur.
  useEffect(() => {
    let cancelled = false;

    async function checkUser() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (authError || !user) {
        router.replace("/auth/login");
        return;
      }

      setUserId(user.id);
      try {
        const profileResponse = await fetch("/api/profile", { cache: "no-store" });
        const profileData = await profileResponse.json().catch(() => null);
        if (profileResponse.ok) setCanAddProducts(profileData?.can_add_products === true);
      } catch (profileError) {
        console.warn("Profil Moshi indisponible pour les modes de création :", profileError);
      }
    }

    void checkUser();

    return () => {
      cancelled = true;
    };
  }, [supabase, router]);

  // Libérer l'URL de prévisualisation.
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelect = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFile = event.target.files?.[0];

    if (!selectedFile) return;

    setError(null);

    if (!ALLOWED_TYPES.includes(selectedFile.type)) {
      setError(
        "Format non pris en charge. Utilise MP4, MOV, WebM ou M4V."
      );
      event.target.value = "";
      return;
    }

    if (selectedFile.size <= 0) {
      setError("Le fichier vidéo est vide.");
      event.target.value = "";
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setError("Vidéo trop lourde (max 500 Mo).");
      event.target.value = "";
      return;
    }

    try {
      const videoDuration = await getVideoDuration(selectedFile);

      if (videoDuration > MAX_DURATION) {
        setError(
          "La vidéo ne doit pas dépasser 3 minutes (180 secondes)."
        );
        event.target.value = "";
        return;
      }

      const newPreviewUrl = URL.createObjectURL(selectedFile);

      setFile(selectedFile);
      setPreviewUrl(newPreviewUrl);
      setDuration(Math.ceil(videoDuration));
      setCoverSecond(Math.min(1, Math.max(0, videoDuration - 0.1)));
      setProgress(0);
      setThumbnailUrl(null);
      setThumbnailError(false);
      try {
        const thumbnail = await extractVideoFrame(selectedFile, Math.min(1, videoDuration - 0.1));
        setThumbnailUrl(thumbnail);
      } catch (thumbnailFailure) {
        console.warn("Extraction miniature vidéo impossible :", thumbnailFailure);
        setThumbnailError(true);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de vérifier cette vidéo."
      );

      event.target.value = "";
    }
  };

  const removeVideo = () => {
    if (uploading) return;

    setFile(null);
    setPreviewUrl(null);
    setThumbnailUrl(null);
    setThumbnailError(false);
    setDuration(null);
    setProgress(0);
    setError(null);

    if (galleryInputRef.current) {
      galleryInputRef.current.value = "";
    }
  };

  const insertHashtag = (tag: string) => {
    const cleanTag = tag
      .replace(/^#/, "")
      .replace(/\s+/g, "");

    if (!cleanTag) return;

    const addition = `#${cleanTag}`;
    const separator =
      caption.length > 0 && !caption.endsWith(" ") ? " " : "";

    setCaption((previous) => `${previous}${separator}${addition} `);
  };

  const handleUpload = async (forceNewSession = false) => {
    if (!file || !userId || uploading) return;

    if (duration === null || duration > MAX_DURATION) {
      setError("La durée de la vidéo est invalide.");
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setUploading(true);
    setProgress(0);
    setUploadStatus("preparing");
    setError(null);

    try {
      await uploadVideoToR2({
        supabase,
        file,
        durationSeconds: duration,
        caption,
        thumbnailDataUrl: thumbnailUrl,
        onProgress: setProgress,
        onStatus: setUploadStatus,
        signal: controller.signal,
        visibility,
        allowComments,
        allowShare,
        allowDownload,
        soundId: soundId || null,
        forceNewSession,
      });

      await clearCreateDraft().catch((draftError) => console.warn("Nettoyage du brouillon après publication impossible :", draftError));
      router.replace("/");
      router.refresh();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Envoi annulé.");
      } else {
        console.error("Erreur publication vidéo :", err);
        const message = err instanceof Error ? err.message : "Une erreur est survenue pendant la publication.";
        if (message.toLowerCase().includes("session a expiré")) {
          try {
            if (file && duration !== null) {
              await saveCreateDraft({
                file, caption, visibility, allowComments, allowShare, allowDownload,
                soundId, thumbnailUrl, duration, coverSecond,
              });
              setAuthExpired(true);
              setError("Ta session a expiré, reconnecte-toi. Ton brouillon est conservé.");
            } else {
              setError(message);
            }
          } catch (draftError) {
            console.error("Sauvegarde du brouillon avant reconnexion impossible :", draftError);
            setError("Ta session a expiré. La sauvegarde du brouillon a échoué : garde cette page ouverte et reconnecte-toi.");
          }
        } else {
          setError(message);
        }
      }
    } finally {
      abortControllerRef.current = null;
      setUploading(false);
      setUploadStatus("idle");
    }
  };

  const cancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  return (
    <main className="flex min-h-[100dvh] flex-col bg-[#F8F7FB] pb-[calc(112px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-gray-100 bg-white px-4 py-4 shadow-sm">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={uploading}
          className="flex h-10 w-10 items-center justify-center rounded-full"
        >
          <ArrowLeft className="h-6 w-6 text-gray-800" />
        </button>

        <h1 className="text-lg font-bold text-gray-900">
          Nouvelle vidéo
        </h1>

        {canAddProducts ? (
          <Link href="/seller" className="rounded-full moshi-gradient px-3 py-2 text-[10px] font-extrabold text-white">
            AJOUTER PRODUIT
          </Link>
        ) : (
          <div className="w-10" />
        )}
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-0 p-5 pb-8">
        <nav aria-label="Modes de création" className="mb-4 flex rounded-2xl bg-white p-1 shadow-sm">
          <span aria-current="page" className="flex-1 rounded-xl bg-gray-900 px-3 py-2.5 text-center text-xs font-bold text-white">
            Vidéo
          </span>
          {canAddProducts && (
            <Link href="/seller" className="flex-1 rounded-xl px-3 py-2.5 text-center text-xs font-bold text-gray-600">
              AJOUTER PRODUIT
            </Link>
          )}
        </nav>
        {!file ? (
          <div className="flex aspect-[9/16] max-h-[55vh] w-full flex-col items-center justify-center gap-6 rounded-3xl border-2 border-dashed border-gray-300 bg-white p-6 shadow-sm">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                <UploadCloud size={32} />
              </div>

              <div>
                <p className="text-lg font-bold text-gray-900">
                  Choisir une vidéo
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  Sélectionne une vidéo depuis ta galerie
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={uploading}
              className="moshi-gradient mt-4 flex w-full items-center justify-center gap-3 rounded-2xl p-4 font-bold text-white shadow-lg transition active:scale-95"
            >
              Ouvrir la galerie
            </button>

            <p className="text-center text-xs text-gray-400">
              MP4, MOV, WebM ou M4V
              <br />
              Maximum 500 Mo · 45 secondes · envoi direct jusqu’à 50 Mo
            </p>
          </div>
        ) : (
          <div className="relative mx-auto aspect-[9/16] max-h-[48vh] w-full overflow-hidden rounded-3xl bg-gradient-to-br from-violet-200 via-pink-100 to-sky-100 shadow-lg">
            {thumbnailUrl && (
              <img
                src={thumbnailUrl}
                alt="Couverture de la vidéo"
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            {!thumbnailUrl && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-violet-700">
                <ImagePlus size={34} />
                <span className="text-xs font-semibold">Aperçu de secours</span>
                {thumbnailError && <span className="text-[10px] text-gray-600">Miniature indisponible, la vidéo reste publiable</span>}
              </div>
            )}
            {previewUrl && (
              <video
                src={previewUrl}
                controls
                playsInline
                preload="metadata"
                poster={thumbnailUrl || undefined}
                className="relative z-10 h-full w-full bg-transparent object-contain"
              />
            )}

            <button
              type="button"
              onClick={removeVideo}
              disabled={uploading}
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md disabled:opacity-50"
            >
              <X size={18} />
            </button>
          </div>
        )}

        <input
          ref={galleryInputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/x-m4v"
          onChange={(event) => void handleFileSelect(event)}
          disabled={uploading}
          className="hidden"
        />

        {file && duration !== null && (
          <>
          <div className="mt-3 flex items-center justify-center gap-2 text-xs font-medium text-gray-500">
            <Clock3 size={15} />

            <span>
              Durée : {Math.floor(duration / 60)} min{" "}
              {duration % 60} s
            </span>

            <span>·</span>

            <span>
              {(file.size / (1024 * 1024)).toFixed(1)} Mo
            </span>
          </div>
          <section className="mt-4 rounded-2xl border border-gray-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-800">Choisir la couverture</span>
              <span className="text-[11px] text-gray-500">{coverSecond.toFixed(1)} s</span>
            </div>
            <input
              aria-label="Choisir l'image de couverture"
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.1}
              value={coverSecond}
              disabled={uploading}
              onChange={async (event) => {
                const second = Number(event.target.value);
                setCoverSecond(second);
                try {
                  setThumbnailUrl(await extractVideoFrame(file, second));
                  setThumbnailError(false);
                } catch (thumbnailFailure) {
                  console.warn("Mise à jour de la couverture impossible :", thumbnailFailure);
                  setThumbnailError(true);
                }
              }}
              className="w-full accent-violet-600"
            />
            <p className="mt-1 text-[10px] text-gray-400">Déplace le curseur pour choisir l'image de couverture</p>
          </section>
          </>
        )}

        <section className="mt-6">
          <label
            htmlFor="video-caption"
            className="ml-1 text-sm font-bold text-gray-900"
          >
            Description de la vidéo
          </label>

          <textarea
            id="video-caption"
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Raconte-nous quelque chose... #Moshi #Togo"
            rows={4}
            maxLength={2200}
            disabled={uploading}
            className="mt-2 w-full resize-none rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-900 outline-none transition focus:border-purple-500 disabled:opacity-60"
          />

          <div className="mt-1 flex justify-between px-1 text-xs text-gray-400">
            <span>{hashtags.length} hashtag(s)</span>
            <span>{caption.length}/2200</span>
          </div>
        </section>

        <section className="mt-5">
          <div className="mb-3 flex items-center gap-2">
            <Hash size={18} className="text-purple-600" />

            <h2 className="text-sm font-bold text-gray-900">
              Hashtags populaires
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {POPULAR_HASHTAGS.map((tag) => {
              const alreadyAdded = hashtags.includes(
                tag.toLocaleLowerCase()
              );

              return (
                <button
                  key={tag}
                  type="button"
                  disabled={alreadyAdded || uploading}
                  onClick={() => insertHashtag(tag)}
                  className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${
                    alreadyAdded
                      ? "border-purple-200 bg-purple-50 text-purple-400"
                      : "border-gray-200 bg-white text-gray-700 hover:border-purple-400 hover:text-purple-600"
                  }`}
                >
                  {alreadyAdded ? "✓ " : ""}#{tag}
                </button>
              );
            })}
          </div>
        </section>

        {hashtags.length > 0 && (
          <section className="mt-5 rounded-2xl border border-purple-100 bg-purple-50 p-4">
            <p className="mb-2 text-xs font-bold text-purple-800">
              Aperçu des hashtags
            </p>

            <div className="flex flex-wrap gap-2">
              {hashtags.map((tag) => (
                <Link
                  key={tag}
                  href={`/hashtag/${encodeURIComponent(tag)}`}
                  className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-purple-700"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-5 space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900">Réglages de publication</h2>
          <label className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-700">
            Qui peut voir la vidéo
            <select value={visibility} disabled={uploading} onChange={(event) => setVisibility(event.target.value as "public" | "followers" | "private")} className="max-w-[150px] rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
              <option value="public">Tout le monde</option>
              <option value="followers">Abonnés</option>
              <option value="private">Moi seul</option>
            </select>
          </label>
          <label className="flex items-center justify-between text-xs font-semibold text-gray-700">
            Autoriser les commentaires
            <input type="checkbox" checked={allowComments} disabled={uploading} onChange={(event) => setAllowComments(event.target.checked)} className="h-4 w-4 accent-violet-600" />
          </label>
          <label className="flex items-center justify-between text-xs font-semibold text-gray-700">
            Autoriser le partage
            <input type="checkbox" checked={allowShare} disabled={uploading} onChange={(event) => setAllowShare(event.target.checked)} className="h-4 w-4 accent-violet-600" />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-700">
            <span>
              Autoriser les téléchargements
              <span className="mt-1 block text-[10px] font-normal text-gray-400">Les vidéos téléchargées porteront le filigrane Moshi.</span>
            </span>
            <input type="checkbox" checked={allowDownload} disabled={uploading} onChange={(event) => setAllowDownload(event.target.checked)} className="h-4 w-4 shrink-0 accent-violet-600" />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-700">
            <span className="flex items-center gap-2"><Music size={15} className="text-violet-600" /> Ajouter un son</span>
            <select value={soundId} disabled={uploading || soundLoading} onChange={(event) => setSoundId(event.target.value)} className="max-w-[175px] rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
              <option value="">{soundLoading ? "Chargement…" : "Aucun son"}</option>
              {sounds.map((sound) => (
                <option key={sound.id} value={sound.id}>
                  {sound.title}{sound.artist ? ` — ${sound.artist}` : ""}
                </option>
              ))}
            </select>
          </label>
        </section>

        {error && (
          <div className="mt-5 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-600">
            <p>{errorWithoutReference}</p>
            {errorReference && (
              <p className="mt-1 text-xs font-semibold text-red-500">
                Réf. {errorReference}
              </p>
            )}
          </div>
        )}
        {authExpired && (
          <button
            type="button"
            onClick={() => router.push("/auth/login?next=%2Fcreate")}
            className="mt-3 w-full rounded-2xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 py-3 text-sm font-bold text-white"
          >
            Se reconnecter et reprendre la publication
          </button>
        )}

        <div className="h-6" />
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-100 bg-white/95 px-5 pt-3 backdrop-blur-xl" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto max-w-md">
          {uploading && (
            <div className="mb-4">
              <div className="mb-2 flex justify-between text-xs font-semibold text-gray-600">
                <span>{uploadStatus === "preparing" ? "Préparation…" : uploadStatus === "processing" ? "Traitement…" : "Envoi de ta vidéo…"}</span>
                <span>{progress}%</span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                <div
                  className="h-full rounded-full bg-purple-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleUpload(Boolean(error))}
            disabled={!file || !userId || uploading || authExpired}
            className="moshi-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-4 font-bold text-white shadow-lg transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                {uploadStatus === "preparing" ? "Préparation…" : uploadStatus === "processing" ? "Traitement…" : `Envoi ${progress} %`}
              </>
            ) : (
              <>
                <CheckCircle2 size={20} />
                {authExpired ? "Reconnecte-toi pour continuer" : error ? "Réessayer" : "Publier la vidéo"}
              </>
            )}
          </button>
          {uploading && (
            <button
              type="button"
              onClick={cancelUpload}
              disabled={uploadStatus === "processing"}
              className="mt-2 w-full py-2 text-xs font-bold text-gray-500 disabled:opacity-40"
            >
              {uploadStatus === "processing" ? "Finalisation en cours…" : "Annuler l'envoi"}
            </button>
          )}
          </div>
        </div>
      </div>
    </main>
  );
}
