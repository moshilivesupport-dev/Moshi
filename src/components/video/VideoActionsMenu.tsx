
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
import { exportVideoWithMoshiWatermark } from "@/lib/video-watermark-export";

interface VideoActionsMenuProps {
  videoId: string;
  videoUrl: string;
  creatorUsername: string;
  creatorId: string;
  allowDownload: boolean;
}

export async function downloadWithWatermark(videoUrl: string, creatorUsername: string) {
  return exportVideoWithMoshiWatermark(videoUrl, creatorUsername);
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
