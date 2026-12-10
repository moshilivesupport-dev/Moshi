
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  MoreHorizontal,
  Repeat2,
  Download,
  Share2,
  BookOpen,
  Loader2,
  Lock,
  Check,
  Captions,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface VideoActionsMenuProps {
  videoId: string;
  videoUrl: string;
  creatorUsername: string;
  creatorId: string;
  allowDownload: boolean;
}

export async function downloadWithWatermark(videoUrl: string, creatorUsername: string) {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof HTMLCanvasElement.prototype.captureStream !== "function"
  ) {
    throw new Error(
      "Ce navigateur ne prend pas en charge l’export vidéo filigrané. Essaie avec une version récente de Safari ou Chrome."
    );
  }

  const response = await fetch(videoUrl, {
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error("Le créateur n'autorise pas le téléchargement de cette vidéo.");
    }
    throw new Error("Impossible de récupérer cette vidéo.");
  }

  // L’export est asynchrone : l’interface reste interactive pendant le traitement.
  const originalBlob = await response.blob();
  if (!originalBlob.size) throw new Error("Le fichier vidéo reçu est vide.");
  const objectUrl = URL.createObjectURL(originalBlob);
  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;

  let canvasStream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let animationFrame = 0;
  let recorder: MediaRecorder | null = null;
  let downloadUrl: string | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Impossible de lire cette vidéo."));
      video.src = objectUrl;
      video.load();
    });

    // Dimensions et durée de la source conservées ; encodage à 30 i/s pour
    // limiter la charge de rendu sur les appareils mobiles.
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("Les dimensions ou la durée de cette vidéo sont invalides.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Impossible de préparer le filigrane.");
    canvasStream = canvas.captureStream(30);

    const videoWithCapture = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const capture = videoWithCapture.captureStream || videoWithCapture.mozCaptureStream;
    let audioTracks: MediaStreamTrack[] = [];
    if (capture) {
      try {
        audioTracks = capture.call(video).getAudioTracks();
      } catch {
        audioTracks = [];
      }
    }

    if (audioTracks.length) {
      audioTracks.forEach(track => canvasStream?.addTrack(track));
    } else if (typeof AudioContext !== "undefined") {
      try {
        audioContext = new AudioContext();
        const source = audioContext.createMediaElementSource(video);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(destination);
        destination.stream.getAudioTracks().forEach(track => canvasStream?.addTrack(track));
        await audioContext.resume();
      } catch (audioError) {
        console.warn("Audio vidéo non disponible dans l’export :", audioError);
      }
    }

    const mimeTypes = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      throw new Error("Aucun format d’export vidéo compatible n’est disponible sur ce navigateur.");
    }

    recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: 5_000_000,
    });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = event => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    const recordingFinished = new Promise<Blob>((resolve, reject) => {
      if (!recorder) return reject(new Error("L’enregistrement n’a pas pu démarrer."));
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder?.mimeType || mimeType }));
      recorder.onerror = () => reject(new Error("L’export vidéo a échoué."));
    });

    const logo = new Image();
    logo.src = "/brand/moshi-logo.jpg";
    try {
      await logo.decode();
    } catch {
      throw new Error("Le logo Moshi est introuvable : export annulé pour éviter une vidéo sans filigrane.");
    }

    const author = creatorUsername.trim().replace(/^@/, "");
    const padding = Math.max(18, Math.round(width * 0.025));
    const logoMaxWidth = Math.round(width * 0.13);
    const logoMaxHeight = Math.round(height * 0.052);
    const logoScale = Math.min(logoMaxWidth / logo.naturalWidth, logoMaxHeight / logo.naturalHeight);
    const logoWidth = logo.naturalWidth * logoScale;
    const logoHeight = logo.naturalHeight * logoScale;
    const fontSize = Math.max(18, Math.round(width * 0.022));
    context.font = `600 ${fontSize}px Arial, sans-serif`;
    const authorWidth = author ? context.measureText(`@${author}`).width : 0;
    const gap = author ? Math.max(8, Math.round(width * 0.008)) : 0;
    const markWidth = logoWidth + gap + authorWidth;
    const markHeight = Math.max(logoHeight, fontSize);
    const positions = [
      { x: padding, y: padding },
      { x: width - padding - markWidth, y: padding },
      { x: padding, y: height - padding - markHeight },
      { x: width - padding - markWidth, y: height - padding - markHeight },
    ];

    const drawFrame = () => {
      context.drawImage(video, 0, 0, width, height);
      const position = positions[Math.floor(Math.max(0, video.currentTime) / 4) % positions.length];
      context.save();
      context.globalAlpha = 0.86;
      context.shadowColor = "rgba(0,0,0,0.65)";
      context.shadowBlur = Math.max(5, Math.round(width * 0.008));
      const logoY = position.y + (markHeight - logoHeight) / 2;
      context.drawImage(logo, position.x, logoY, logoWidth, logoHeight);
      if (author) {
        context.fillStyle = "#fff";
        context.textBaseline = "middle";
        context.fillText(`@${author}`, position.x + logoWidth + gap, position.y + markHeight / 2, Math.max(0, width * 0.42));
      }
      context.restore();
      if (!video.ended) animationFrame = requestAnimationFrame(drawFrame);
    };

    video.currentTime = 0;
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("ended", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("La lecture de la vidéo a été interrompue pendant l’export.")), { once: true });
      recorder!.start(1000);
      void video.play().then(drawFrame).catch(reject);
    });

    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder.state !== "inactive") recorder.stop();
    const finalBlob = await recordingFinished;
    if (!finalBlob.size) throw new Error("Le fichier exporté est vide.");

    const extension = (recorder.mimeType || mimeType).includes("mp4") ? "mp4" : "webm";
    downloadUrl = URL.createObjectURL(finalBlob);
    const anchor = document.createElement("a");
    anchor.href = downloadUrl;
    anchor.download = `moshi-video.${extension}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    }, 30000);
  } catch (error) {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* arrêt déjà effectué */ }
    }
    throw error;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
    canvasStream?.getTracks().forEach(track => track.stop());
    if (audioContext && audioContext.state !== "closed") {
      try { await audioContext.close(); } catch { /* fermeture best effort */ }
    }
  }
}

export default function VideoActionsMenu({
  videoId,
  videoUrl,
  creatorUsername,
  creatorId,
  allowDownload,
}: VideoActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [hasReposted, setHasReposted] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  const [supabase] = useState(() => createClient());

  useEffect(() => {
    let cancelled = false;

    const loadRepostStatus = async () => {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        if (!cancelled) {
          setUserId(null);
          setHasReposted(false);
        }
        return;
      }

      if (!cancelled) {
        setUserId(user.id);
      }

      const { data, error } = await supabase
        .from("video_reposts")
        .select("id")
        .eq("video_id", videoId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        console.error("Vérification republication :", error);
        return;
      }

      setHasReposted(!!data);
    };

    void loadRepostStatus();

    return () => {
      cancelled = true;
    };
  }, [supabase, videoId]);

  const getUser = async () => {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      throw new Error(
        "Connecte-toi pour utiliser cette fonctionnalité."
      );
    }

    return user;
  };

  const handleRepost = async () => {
    try {
      setBusy("repost");

      const user = await getUser();

      if (hasReposted) {
        const { error } = await supabase
          .from("video_reposts")
          .delete()
          .eq("video_id", videoId)
          .eq("user_id", user.id);

        if (error) throw error;

        setHasReposted(false);
        window.dispatchEvent(
          new CustomEvent("moshi:reposts-updated")
        );

        alert("Republication annulée.");
      } else {
        const { error } = await supabase
          .from("video_reposts")
          .insert({
            video_id: videoId,
            user_id: user.id,
          });

        if (error) {
          if (error.code === "23505") {
            setHasReposted(true);
            return;
          }

          throw error;
        }

        setHasReposted(true);
        window.dispatchEvent(
          new CustomEvent("moshi:reposts-updated")
        );

        alert("Vidéo republiée !");
      }

      setOpen(false);
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Impossible de modifier cette republication."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    if (!allowDownload) {
      alert(
        "Le créateur n'autorise pas le téléchargement de cette vidéo."
      );
      return;
    }

    try {
      setBusy("download");

      // Le serveur vérifie à nouveau le droit de téléchargement.
      const protectedDownloadUrl =
        `/api/videos/${encodeURIComponent(videoId)}?download=1`;

      await downloadWithWatermark(protectedDownloadUrl, creatorUsername);

      setOpen(false);
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Impossible de télécharger cette vidéo."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/videos/${videoId}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Vidéo Moshi",
          text: `Découvre cette vidéo de @${creatorUsername} sur Moshi`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        alert("Lien copié !");
      }

      setOpen(false);
    } catch (error) {
      if (
        error instanceof Error &&
        error.name !== "AbortError"
      ) {
        alert("Impossible de partager cette vidéo.");
      }
    }
  };

  const handleAddStory = async () => {
    try {
      setBusy("story");

      const user = await getUser();
      const { data: source, error: sourceError } = await supabase
        .from("videos")
        .select("id,user_id,status,is_public,allow_share,product_id")
        .eq("id", videoId)
        .maybeSingle();
      if (sourceError) throw sourceError;
      if (!source || source.status !== "published" || source.is_public !== true || source.product_id) {
        throw new Error("Cette vidéo n’est plus disponible au partage.");
      }
      if (source.user_id !== user.id && source.allow_share !== true) {
        throw new Error("Le créateur n’autorise pas le partage de cette vidéo.");
      }

      const { error } = await supabase.from("stories").insert({
        user_id: user.id,
        media_url: videoUrl,
        media_type: "video",
        caption: `Vidéo de @${creatorUsername}`,
        source_video_id: videoId,
        duration: 5,
        expires_at: new Date(
          Date.now() + 24 * 60 * 60 * 1000
        ).toISOString(),
      });

      if (error) throw error;

      alert("Vidéo ajoutée à ta story pour 24 heures !");
      setOpen(false);
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Impossible d'ajouter cette vidéo en story."
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative flex flex-col items-center">
      <button
        type="button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((value) => !value)}
        aria-label="Autres actions"
        aria-expanded={open}
        className="moshi-glass flex h-10 w-10 items-center justify-center rounded-full"
      >
        <MoreHorizontal size={23} className="text-white" />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Fermer le menu"
            onClick={() => !busy && setOpen(false)}
            className="fixed inset-0 z-[80] cursor-default"
          />

          <div
            onPointerDown={(event) => event.stopPropagation()}
            className="absolute bottom-12 right-0 z-[90] w-[245px] overflow-hidden rounded-2xl border border-white/15 bg-[#17151d]/95 p-2 text-white shadow-2xl backdrop-blur-xl"
          >
            <button
              type="button"
              disabled={!!busy || !userId}
              onClick={() => void handleRepost()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-white/10 disabled:opacity-50"
            >
              {busy === "repost" ? (
                <Loader2 size={19} className="animate-spin" />
              ) : hasReposted ? (
                <Check size={19} />
              ) : (
                <Repeat2 size={19} />
              )}

              {hasReposted
                ? "Annuler la republication"
                : "Republier la vidéo"}
            </button>

            <button
              type="button"
              disabled={!!busy || !allowDownload}
              onClick={() => void handleDownload()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy === "download" ? (
                <Loader2 size={19} className="animate-spin" />
              ) : allowDownload ? (
                <Download size={19} />
              ) : (
                <Lock size={19} />
              )}

              <span className="flex-1">Télécharger</span>

              {!allowDownload && (
                <span className="text-[10px] text-white/45">
                  Désactivé
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={!!busy}
              onClick={() => void handleShare()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-white/10 disabled:opacity-50"
            >
              <Share2 size={19} />
              Partager
            </button>

            {userId === creatorId && (
              <Link
                href={"/video/" + videoId + "/subtitles"}
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-white/10"
              >
                <Captions size={19} />
                Modifier les sous-titres
              </Link>
            )}

            <div className="my-1 border-t border-white/10" />

            <button
              type="button"
              disabled={!!busy}
              onClick={() => void handleAddStory()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-white/10 disabled:opacity-50"
            >
              {busy === "story" ? (
                <Loader2 size={19} className="animate-spin" />
              ) : (
                <BookOpen size={19} />
              )}

              Ajouter en story
            </button>
          </div>
        </>
      )}
    </div>
  );
}
