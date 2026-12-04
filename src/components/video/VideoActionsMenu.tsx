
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
      "Ton navigateur ne permet pas le téléchargement filigrané."
    );
  }

  const response = await fetch(videoUrl, {
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error(
        "Le créateur n'autorise pas le téléchargement de cette vidéo."
      );
    }

    throw new Error("Impossible de récupérer cette vidéo.");
  }

  const originalBlob = await response.blob();
  const objectUrl = URL.createObjectURL(originalBlob);
  const video = document.createElement("video");

  video.src = objectUrl;
  video.playsInline = true;
  video.muted = false;
  video.preload = "auto";

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(new Error("Impossible de lire cette vidéo."));
    });

    const width = video.videoWidth || 720;
    const height = video.videoHeight || 1280;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Impossible de préparer le filigrane.");
    }

    const canvasStream = canvas.captureStream(30);

    const videoWithCapture = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };

    const capture =
      videoWithCapture.captureStream ||
      videoWithCapture.mozCaptureStream;

    if (capture) {
      const originalStream = capture.call(video);

      originalStream.getAudioTracks().forEach((track) => {
        canvasStream.addTrack(track);
      });
    }

    const mimeTypes = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4",
    ];

    const mimeType = mimeTypes.find((type) =>
      MediaRecorder.isTypeSupported(type)
    );

    if (!mimeType) {
      throw new Error(
        "Format vidéo non pris en charge par ce navigateur."
      );
    }

    const recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: 5_000_000,
    });

    const chunks: BlobPart[] = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    const recordingFinished = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        resolve(
          new Blob(chunks, {
            type: recorder.mimeType || mimeType,
          })
        );
      };

      recorder.onerror = () => {
        reject(new Error("Le téléchargement a échoué."));
      };
    });

    const logo = new Image();
    logo.src = "/brand/moshi-logo.jpg";
    try {
      await logo.decode();
    } catch (logoError) {
      console.warn("Logo Moshi indisponible pour le filigrane :", logoError);
    }

    let animationFrame = 0;

    const drawFrame = () => {
      if (video.ended || video.paused) return;

      context.drawImage(video, 0, 0, width, height);

      const padding = Math.max(18, Math.round(width * 0.025));
      const logoMaxWidth = Math.round(width * 0.24);
      const logoMaxHeight = Math.round(height * 0.065);
      // Le filigrane est la marque Moshi uniquement, jamais le nom du créateur.
      const drawMoshiWatermark = () => {
        context.save();
        context.globalAlpha = 0.94;
        if (logo.complete && logo.naturalWidth > 0) {
          const ratio = Math.min(
            logoMaxWidth / logo.naturalWidth,
            logoMaxHeight / logo.naturalHeight
          );
          const logoWidth = logo.naturalWidth * ratio;
          const logoHeight = logo.naturalHeight * ratio;
          const x = width - padding - logoWidth;
          const y = height - padding - logoHeight;
          context.fillStyle = "rgba(0,0,0,0.34)";
          const radius = Math.max(8, Math.round(logoHeight * 0.18));
          context.beginPath();
          context.roundRect(
            x - padding * 0.35,
            y - padding * 0.2,
            logoWidth + padding * 0.7,
            logoHeight + padding * 0.4,
            radius
          );
          context.fill();
          context.drawImage(logo, x, y, logoWidth, logoHeight);
        } else {
          const fontSize = Math.max(20, Math.round(width * 0.035));
          context.textAlign = "right";
          context.textBaseline = "bottom";
          context.shadowColor = "rgba(0,0,0,0.85)";
          context.shadowBlur = 7;
          context.fillStyle = "#ffffff";
          context.font = `bold ${fontSize}px Arial`;
          context.fillText("MOSHI", width - padding, height - padding);
        }
        context.restore();
      };

      drawMoshiWatermark();
      context.save();
      context.textAlign = "left";
      context.textBaseline = "bottom";
      context.shadowColor = "rgba(0,0,0,0.85)";
      context.shadowBlur = 7;
      context.fillStyle = "#ffffff";
      context.font = `bold ${Math.max(16, Math.round(width * 0.022))}px Arial`;
      context.fillText("@" + creatorUsername.replace(/[^\\p{L}\\p{N}_.-]/gu, "").slice(0,40), padding, height - padding);
      context.restore();

      animationFrame = requestAnimationFrame(drawFrame);
    };

    video.currentTime = 0;
    await video.play();

    recorder.start(250);
    drawFrame();

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
    });

    cancelAnimationFrame(animationFrame);

    if (recorder.state !== "inactive") {
      recorder.stop();
    }

    const finalBlob = await recordingFinished;

    if (!finalBlob.size) {
      throw new Error("Le fichier téléchargé est vide.");
    }

    const extension = mimeType.includes("mp4") ? "mp4" : "webm";
    const downloadUrl = URL.createObjectURL(finalBlob);
    const anchor = document.createElement("a");

    anchor.href = downloadUrl;
    anchor.download = `moshi-video.${extension}`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(downloadUrl);
    }, 30000);
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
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
