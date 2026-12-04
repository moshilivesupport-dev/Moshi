
"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Music,
  X,
  Play,
  Pause,
  Loader2,
  Check,
  SwitchCamera,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadVideoToR2 } from "@/lib/video-upload";

type Sound = {
  id: string;
  title: string;
  artist: string | null;
  url: string;
};

function getSupportedMimeType(): string {
  const candidates = [
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];

  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }

  return "";
}

export default function RecordVideoPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingStartedAtRef = useRef<number>(0);
  const musicElementRef = useRef<HTMLAudioElement | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingStoppedRef = useRef(false);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("environment");
  const [cameraRetry, setCameraRetry] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [filter, setFilter] = useState("none");
  const [recordingLimit, setRecordingLimit] = useState(15);
  const [error, setError] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewDuration, setPreviewDuration] = useState(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);

  const [showMusicMenu, setShowMusicMenu] = useState(false);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [selectedMusic, setSelectedMusic] = useState<Sound | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // Authentification.
  useEffect(() => {
    let cancelled = false;

    async function getUser() {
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
    }

    void getUser();

    return () => {
      cancelled = true;
    };
  }, [supabase, router]);

  // Charger la caméra.
  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Caméra non prise en charge par ce navigateur.");
        }

        const mediaStream =
          await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: cameraFacing,
              width: { ideal: 1080 },
              height: { ideal: 1920 },
            },
            audio: true,
          });

        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }

        cameraStreamRef.current = mediaStream;
        setStream(mediaStream);

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error("Erreur caméra :", err);

        if (!cancelled) {
          setError(
            "Impossible d'accéder à la caméra ou au microphone. Vérifie les autorisations."
          );
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;

      if (recordingTimerRef.current !== null) {
        window.clearTimeout(recordingTimerRef.current);
      }

      cameraStreamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      musicElementRef.current?.pause();
    };
  }, [cameraFacing, cameraRetry]);

  // Charger les musiques.
  useEffect(() => {
    if (!showMusicMenu || sounds.length > 0) return;

    let cancelled = false;

    async function fetchSounds() {
      setLoadingSounds(true);

      const { data, error: soundsError } = await supabase
        .from("sounds")
        .select("id, title, artist, url:audio_url")
        .order("created_at", { ascending: false });

      if (cancelled) return;

      if (soundsError) {
        console.error("Chargement des musiques :", soundsError);
        setError("Impossible de charger les musiques.");
      } else {
        setSounds((data || []) as Sound[]);
      }

      setLoadingSounds(false);
    }

    void fetchSounds();

    return () => {
      cancelled = true;
    };
  }, [showMusicMenu, sounds.length, supabase]);

  const stopMusic = () => {
    if (musicElementRef.current) {
      musicElementRef.current.pause();
      musicElementRef.current.currentTime = 0;
      musicElementRef.current = null;
    }

    setIsPlayingPreview(false);
  };

  const toggleMusicPreview = (music: Sound) => {
    const audio = audioRef.current;

    if (!audio) return;

    if (
      isPlayingPreview &&
      selectedMusic?.id === music.id
    ) {
      audio.pause();
      setIsPlayingPreview(false);
      return;
    }

    audio.src = music.url;
    audio.play().then(() => {
      setSelectedMusic(music);
      setIsPlayingPreview(true);
    }).catch(() => {
      setError("Impossible de lire cette musique.");
    });
  };

  const confirmMusic = (music: Sound) => {
    setSelectedMusic(music);
    setShowMusicMenu(false);

    if (audioRef.current) {
      audioRef.current.pause();
    }

    setIsPlayingPreview(false);
  };

  const publishRecording = async (
    blob: Blob,
    durationSeconds: number
  ) => {
    if (!userId) {
      throw new Error("Tu dois être connecté pour publier.");
    }

    if (blob.size <= 0) {
      throw new Error("L'enregistrement vidéo est vide.");
    }

    const extension = blob.type.includes("mp4") ? "mp4" : "webm";

    const file = new File(
      [blob],
      `moshi-video-${Date.now()}.${extension}`,
      { type: blob.type }
    );

    const caption = selectedMusic
      ? `Vidéo enregistrée avec la musique : ${selectedMusic.title}`
      : "Vidéo enregistrée sur Moshi";

    await uploadVideoToR2({
      supabase,
      file,
      durationSeconds,
      caption,
      onProgress: setUploadProgress,
    });
  };

  const finishRecording = () => {
    const recorder = mediaRecorderRef.current;

    if (!recorder || recordingStoppedRef.current) return;

    recordingStoppedRef.current = true;

    if (recordingTimerRef.current !== null) {
      window.clearTimeout(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    if (recorder.state !== "inactive") {
      recorder.stop();
    }

    setIsRecording(false);
    stopMusic();
  };

  const startRecording = async () => {
    if (!stream || !userId || isRecording || isUploading) return;

    setError(null);
    chunksRef.current = [];
    recordingStoppedRef.current = false;

    try {
      const mimeType = getSupportedMimeType();

      if (!mimeType) {
        throw new Error(
          "Ton navigateur ne prend pas en charge l'enregistrement vidéo."
        );
      }

      const finalTracks: MediaStreamTrack[] = [
        ...stream.getVideoTracks(),
        ...stream.getAudioTracks(),
      ];

      // La musique choisie est utilisée comme aperçu/choix.
      // On conserve le microphone dans l'enregistrement pour
      // éviter de créer une piste audio vide.
      const finalStream = new MediaStream(finalTracks);

      const recorder = new MediaRecorder(finalStream, {
        mimeType,
        videoBitsPerSecond: 2_500_000,
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        setError("Une erreur est survenue pendant l'enregistrement.");
        setIsRecording(false);
      };

      recorder.onstop = async () => {
        const elapsedSeconds =
          (Date.now() - recordingStartedAtRef.current) / 1000;

        const durationSeconds = Math.max(
          1,
          Math.min(
            recordingLimit,
            Math.ceil(elapsedSeconds)
          )
        );

        const blob = new Blob(chunksRef.current, {
          type: mimeType.split(";")[0],
        });

        if (!blob.size) { setError("L'enregistrement est vide. Réessaie."); return; }
        setPreviewDuration(durationSeconds);
        setPreviewBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
      };

      mediaRecorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();

      recorder.start(1000);
      setIsRecording(true);

      recordingTimerRef.current = window.setTimeout(() => {
        finishRecording();
      }, recordingLimit * 1000);
    } catch (err) {
      console.error("Démarrage enregistrement :", err);

      setError(
        err instanceof Error
          ? err.message
          : "Impossible de démarrer l'enregistrement."
      );
    }
  };

  const stopRecording = () => {
    finishRecording();
  };

  const importVideoToCreate = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setError("Sélectionne une vidéo pour la publier.");
      return;
    }
    setError(null);
    try {
      const objectUrl = URL.createObjectURL(file);
      const metadataVideo = document.createElement("video");
      metadataVideo.preload = "metadata";
      const duration = await new Promise<number>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("Lecture de la vidéo trop longue.")), 15000);
        metadataVideo.onloadedmetadata = () => { window.clearTimeout(timeout); resolve(metadataVideo.duration); };
        metadataVideo.onerror = () => { window.clearTimeout(timeout); reject(new Error("Impossible de lire cette vidéo.")); };
        metadataVideo.src = objectUrl;
      });
      URL.revokeObjectURL(objectUrl);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 600) throw new Error("La vidéo doit durer au maximum 10 minutes.");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("moshi-create-video-draft", 1);
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("drafts")) request.result.createObjectStore("drafts"); };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Brouillons indisponibles."));
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("drafts", "readwrite");
        transaction.objectStore("drafts").put({
          file,
          caption: selectedMusic ? `Vidéo avec le son : ${selectedMusic.title}` : "",
          visibility: "public",
          allowComments: true,
          allowShare: true,
          allowDownload: false,
          soundId: selectedMusic?.id || "",
          thumbnailUrl: null,
          duration,
          coverSecond: 0,
        }, "current");
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error("Impossible d'enregistrer le brouillon."));
      });
      db.close();
      router.push("/create");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'importer cette vidéo.");
    }
  };

  const retryCamera = () => { setError(null); setCameraRetry(value => value + 1); };
  const flipCamera = () => { if (!isRecording) setCameraFacing(value => value === "environment" ? "user" : "environment"); };

  const discardPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewBlob(null);
    setPreviewUrl(null);
    setPreviewDuration(0);
  };

  const publishPreview = async () => {
    if (!previewBlob || !previewDuration) return;
    setIsUploading(true);
    setUploadProgress(0);
    setError(null);
    try {
      await publishRecording(previewBlob, previewDuration);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de publier la vidéo.");
      setIsUploading(false);
    }
  };

  if (isUploading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--moshi-bg)] p-6 text-[var(--moshi-text)]">
        <Loader2 className="mb-4 h-12 w-12 animate-spin text-moshi-purple" />

        <h2 className="mb-2 text-xl font-bold">
          Publication en cours...
        </h2>

        <p className="mb-4 text-center text-sm text-gray-500">
          Ta vidéo est en cours d'envoi. Ne ferme pas cette page.
        </p>

        <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-gray-100">
          <div
            className="h-full rounded-full bg-purple-500 transition-all"
            style={{ width: `${uploadProgress}%` }}
          />
        </div>

        <p className="mt-2 text-sm text-gray-400">
          {uploadProgress} %
        </p>
      </div>
    );
  }

  if (previewBlob && previewUrl) {
    return (
      <main className="fixed inset-0 z-[80] flex flex-col bg-[var(--moshi-bg)] p-3 pt-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+12px)] text-[var(--moshi-text)]">
        <header className="mb-3 flex items-center justify-between"><button type="button" onClick={discardPreview} className="rounded-full bg-white p-2 shadow" aria-label="Reprendre"><X size={20}/></button><h1 className="font-extrabold">Aperçu de ta vidéo</h1><span className="w-9"/></header>
        <div className="min-h-0 flex-1 overflow-hidden rounded-[28px] bg-slate-200"><video src={previewUrl} autoPlay loop controls playsInline className="h-full w-full object-contain"/></div>
        {error&&<p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="mt-4 flex gap-3"><button type="button" onClick={discardPreview} className="flex-1 rounded-full border bg-white py-3 text-sm font-bold">Reprendre</button><button type="button" onClick={()=>void publishPreview()} disabled={isUploading} className="moshi-gradient flex flex-1 items-center justify-center gap-2 rounded-full py-3 text-sm font-bold text-white">{isUploading?<Loader2 className="animate-spin" size={18}/>:<Check size={18}/>} {isUploading?`Envoi ${uploadProgress}%`:"Suivant"}</button></div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-[100dvh] flex-col bg-[var(--moshi-bg)] px-2 pt-[calc(env(safe-area-inset-top)+8px)] pb-[calc(env(safe-area-inset-bottom)+8px)] text-[var(--moshi-text)]">
      <audio
        ref={audioRef}
        onEnded={() => setIsPlayingPreview(false)}
      />

      <header className="absolute left-2 right-2 top-[calc(env(safe-area-inset-top)+8px)] z-20 flex items-center justify-between p-3">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={isRecording}
          className="rounded-full bg-white/80 p-2 text-gray-900 shadow-sm"
        >
          <ArrowLeft size={24} />
        </button>

        <button
          type="button"
          onClick={() => setShowMusicMenu(true)}
          disabled={isRecording}
          className="flex items-center gap-2 rounded-full border border-white/50 bg-white/75 text-gray-900 px-4 py-2 text-sm font-semibold backdrop-blur-md"
        >
          <Music size={16} />
          {selectedMusic ? "Musique choisie" : "Ajouter une musique"}
        </button>

        <button type="button" onClick={flipCamera} disabled={isRecording} aria-label="Retourner la caméra" className="rounded-full bg-white/80 p-2 text-gray-900 shadow-sm"><SwitchCamera size={20}/></button>
      </header>

      <div className="relative mx-1 mt-12 mb-2 flex flex-1 items-center justify-center overflow-hidden rounded-[28px] bg-slate-200">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover"
          style={{ filter }}
        />

        {error && (
          <div className="absolute bottom-4 left-4 right-4 rounded-xl bg-white/95 p-3 text-center text-sm text-rose-700 shadow">
            {error}
          </div>
        )}

        {!stream && !error && <div className="absolute inset-0 flex items-center justify-center bg-[var(--moshi-surface-muted)]"><Loader2 className="h-10 w-10 animate-spin text-moshi-purple" /></div>}
        {!stream && error && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[var(--moshi-surface-muted)] p-6 text-center"><p className="text-sm font-semibold text-[var(--moshi-text)]">{error}</p><button type="button" onClick={retryCamera} className="moshi-gradient rounded-full px-5 py-2.5 text-sm font-bold text-white">Réessayer</button><button type="button" onClick={() => router.push("/create")} className="text-sm font-semibold text-moshi-purple">Importer depuis la galerie</button></div>}
      </div>

      <div className="z-20 bg-white p-6">
        <div className="mb-3 flex items-center justify-center gap-4">
          {[{label:"10 min",value:600},{label:"60 s",value:60},{label:"15 s",value:15}].map(option => (
            <button key={option.value} type="button" onClick={() => setRecordingLimit(option.value)} className={recordingLimit === option.value ? "rounded-full bg-gray-100 px-3 py-1.5 text-xs font-extrabold text-gray-900" : "px-2 py-1.5 text-xs font-bold text-gray-500"}>{option.label}</button>
          ))}
        </div>
        <div className="hide-scrollbar flex justify-center gap-3 overflow-x-auto pb-4">
          {[
            { label: "Normal", value: "none" },
            { label: "Noir & Blanc", value: "grayscale(100%)" },
            { label: "Sépia", value: "sepia(100%)" },
            {
              label: "Vif",
              value: "saturate(200%) contrast(120%)",
            },
          ].map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              disabled={isRecording}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-bold ${
                filter === item.value
                  ? "bg-white text-black"
                  : "bg-gray-100 text-gray-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mb-2 flex items-center justify-center gap-7 whitespace-nowrap text-[11px] font-extrabold tracking-wide">
          <button type="button" onClick={() => router.push("/live/start")} className="text-gray-500">LIVE</button>
          <span className="text-moshi-purple">CAMÉRA</span>
          <button type="button" onClick={() => router.push("/create")} className="text-gray-500">CRÉER</button>
        </div>
        <div className="flex h-20 items-center justify-center">
          {!isRecording ? (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={!stream || !userId}
              className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white transition-transform active:scale-95 disabled:opacity-40"
            >
              <div className="h-16 w-16 rounded-full moshi-gradient" />
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="flex h-20 w-20 animate-pulse items-center justify-center rounded-full border-4 border-white transition-transform active:scale-95"
            >
              <div className="h-10 w-10 rounded-md moshi-gradient" />
            </button>
          )}
        </div>

        <p className="mt-2 text-center text-xs text-gray-600">
          {isRecording
            ? `Enregistrement en cours — maximum ${recordingLimit >= 60 ? `${Math.floor(recordingLimit / 60)} min` : `${recordingLimit} s`}`
            : "Appuie sur le bouton Moshi pour enregistrer"}
        </p>
      </div>

      {showMusicMenu && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/20">
          <div className="flex h-2/3 flex-col rounded-t-3xl bg-white text-[var(--moshi-text)] p-6">
            <div className="mb-6 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                Choisir une musique
              </h2>

              <button
                type="button"
                onClick={() => setShowMusicMenu(false)}
                className="rounded-full bg-gray-100 p-2 text-gray-700"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto">
              {loadingSounds ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
              ) : sounds.length === 0 ? (
                <div className="py-10 text-center text-gray-400">
                  Aucune musique disponible pour le moment.
                </div>
              ) : (
                sounds.map((music) => (
                  <div
                    key={music.id}
                    className={`flex items-center justify-between rounded-xl border p-3 ${
                      selectedMusic?.id === music.id
                        ? "border-purple-500 bg-purple-500/10"
                        : "border-gray-200 bg-gray-50"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-800 text-moshi-purple">
                        <Music size={20} />
                      </div>

                      <div>
                        <p className="text-sm font-semibold">
                          {music.title}
                        </p>

                        {music.artist && (
                          <p className="text-xs text-gray-400">
                            {music.artist}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleMusicPreview(music)}
                        className="rounded-full bg-gray-800 p-2 text-white"
                      >
                        {isPlayingPreview &&
                        selectedMusic?.id === music.id ? (
                          <Pause size={16} />
                        ) : (
                          <Play size={16} />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => confirmMusic(music)}
                        className="rounded-full moshi-gradient px-4 py-1.5 text-xs font-bold"
                      >
                        Utiliser
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
