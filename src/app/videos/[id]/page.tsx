
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import {
  ArrowLeft,
  Heart,
  MessageCircle,
  Share2,
  Volume2,
  VolumeX,
  Eye,
  Bookmark,
  Download,
  Loader2,
  Play,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CommentsSheet from "@/components/video/CommentsSheet";
import VideoWatermark from "@/components/video/VideoWatermark";

type Profile = {
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type Video = {
  id: string;
  url: string;
  thumbnail_url: string | null;
  caption: string | null;
  like_count: number;
  comment_count: number;
  view_count: number;
  user_id: string;
  status: string;
  allow_download: boolean;
  profiles?: Profile | null;
};

export default function VideoDetailPage() {
  const params = useParams();
  const id = params?.id;
  const videoId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = searchParams.get("source");
  const profileId = searchParams.get("profileId");
  const profileTab = searchParams.get("tab") || "videos";

  const supabase = useMemo(() => createClient(), []);

  const [video, setVideo] = useState<Video | null>(null);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [viewCount, setViewCount] = useState(0);
  const [commentCount, setCommentCount] = useState(0);
  const [currentUser, setCurrentUser] = useState<{ id: string } | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [playlistIds, setPlaylistIds] = useState<string[]>([]);
  const touchStartY = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const didSwipeRef = useRef(false);

  const playbackUrl = videoId
    ? `/api/videos/${encodeURIComponent(videoId)}`
    : "";

  const downloadUrl = videoId
    ? `/api/videos/${encodeURIComponent(videoId)}?download=1`
    : "";

  const posterUrl = video?.thumbnail_url
    ? video.thumbnail_url.startsWith(`thumbnails/${video.user_id}/`)
      ? `/api/videos/${encodeURIComponent(video.id)}?thumbnail=1`
      : video.thumbnail_url
    : undefined;

  const loadCommentCount = useCallback(async () => {
    if (!videoId) return;

    const { count, error } = await supabase
      .from("video_comments")
      .select("id", { count: "exact", head: true })
      .eq("video_id", videoId);

    if (!error && count !== null) {
      setCommentCount(count);
    }
  }, [supabase, videoId]);

  const loadVideo = useCallback(async () => {
    if (!videoId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setPageError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      setCurrentUser(user ? { id: user.id } : null);

      const { data: videoData, error: videoError } = await supabase
        .from("videos")
        .select(
          "id, url, thumbnail_url, caption, like_count, comment_count, view_count, user_id, status, allow_download"
        )
        .eq("id", videoId)
        .in("status", ["published", "hidden"])
        .maybeSingle();

      if (videoError) throw videoError;

      if (!videoData) {
        setVideo(null);
        return;
      }

      // Les vidéos masquées du profil sont accessibles uniquement à leur propriétaire.
      if (videoData.status === "hidden" && user?.id !== videoData.user_id) {
        setVideo(null);
        setPageError("Cette vidéo privée n’est pas accessible avec ce compte.");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("username, full_name, avatar_url")
        .eq("id", videoData.user_id)
        .maybeSingle();

      if (profileError) {
        console.warn("Profil vidéo indisponible :", profileError.message);
      }

      const loadedVideo: Video = {
        ...videoData,
        // Ne jamais exposer directement l'URL de stockage au lecteur.
        url: playbackUrl,
        profiles: profile ?? null,
      };

      setVideo(loadedVideo);
      setLikeCount(videoData.like_count ?? 0);
      setViewCount(videoData.view_count ?? 0);
      setCommentCount(videoData.comment_count ?? 0);

      if (user) {
        const [likeResult, saveResult] = await Promise.all([
          supabase
            .from("video_likes")
            .select("video_id")
            .eq("video_id", videoId)
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("video_saves")
            .select("video_id")
            .eq("video_id", videoId)
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

        if (likeResult.error) {
          console.warn(
            "Vérification du J'aime impossible :",
            likeResult.error.message
          );
        }

        if (saveResult.error) {
          console.warn(
            "Vérification de l'enregistrement impossible :",
            saveResult.error.message
          );
        }

        setIsLiked(!!likeResult.data);
        setIsSaved(!!saveResult.data);

        if (videoData.status === "published") {
          const { error: rpcError } = await supabase.rpc(
            "increment_video_view",
            { vid_id: videoId }
          );

          if (rpcError) {
            console.warn(
              "Comptabilisation de la vue impossible :",
              rpcError.message
            );
          } else {
            const { data: updatedVideo, error: countError } = await supabase
              .from("videos")
              .select("view_count")
              .eq("id", videoId)
              .maybeSingle();

            if (!countError && updatedVideo) {
              setViewCount(updatedVideo.view_count ?? 0);
              setVideo((current) =>
                current
                  ? {
                      ...current,
                      view_count: updatedVideo.view_count ?? 0,
                    }
                  : current
              );
            }
          }
        }
      } else {
        setIsLiked(false);
        setIsSaved(false);
      }
    } catch (error) {
      console.error("Erreur de chargement vidéo :", error);
      setPageError("Impossible de charger cette vidéo. Réessaie.");
    } finally {
      setLoading(false);
    }
  }, [supabase, videoId, playbackUrl]);

  useEffect(() => {
    void loadVideo();
  }, [loadVideo]);

  useEffect(() => {
    const element = videoRef.current;
    if (!element || !video?.id) return;

    let cancelled = false;
    element.pause();
    element.currentTime = 0;
    element.muted = false;
    setMuted(false);
    setIsPlaying(false);

    const startPlayback = async () => {
      try {
        await element.play();
        if (!cancelled) setIsPlaying(true);
      } catch {
        // iOS/Safari bloque souvent l'autoplay avec le son.
        // On tente alors la lecture automatique muette, puis l'utilisateur
        // peut activer le son avec le bouton dédié.
        if (cancelled) return;
        element.muted = true;
        setMuted(true);
        try {
          await element.play();
          if (!cancelled) setIsPlaying(true);
        } catch {
          if (!cancelled) setIsPlaying(false);
        }
      }
    };

    void startPlayback();
    return () => {
      cancelled = true;
      element.pause();
    };
  }, [video?.id]);

  const togglePlayback = async () => {
    const element = videoRef.current;
    if (!element) return;

    if (!element.paused) {
      element.pause();
      setIsPlaying(false);
      return;
    }

    try {
      element.muted = muted;
      await element.play();
      setIsPlaying(true);
    } catch {
      element.muted = true;
      setMuted(true);
      try {
        await element.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const toggleSound = async () => {
    const element = videoRef.current;
    if (!element) return;
    const nextMuted = !muted;
    element.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && element.paused) {
      try {
        await element.play();
        setIsPlaying(true);
      } catch {
        element.muted = true;
        setMuted(true);
      }
    }
  };

  useEffect(() => {
    let active = true;
    const loadProfilePlaylist = async () => {
      if (source !== "profile" || !profileId) {
        setPlaylistIds([]);
        return;
      }
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (profileTab === "private" && auth.user?.id !== profileId) {
          setPlaylistIds([]);
          return;
        }
        let ids: string[] = [];
        if (profileTab === "videos" || profileTab === "private") {
          const { data, error } = await supabase.from("videos").select("id")
            .eq("user_id", profileId)
            .eq("status", profileTab === "private" ? "hidden" : "published")
            .order("created_at", { ascending: false }).limit(60);
          if (error) throw error;
          ids = (data || []).map((row) => row.id);
        } else if (["saved", "liked", "reposted"].includes(profileTab)) {
          const table = profileTab === "saved" ? "video_saves" : profileTab === "liked" ? "video_likes" : "video_reposts";
          const { data, error } = await supabase.from(table).select("video_id")
            .eq("user_id", profileId).order("created_at", { ascending: false }).limit(60);
          if (error) throw error;
          const candidates = (data || []).map((row) => row.video_id);
          if (candidates.length) {
            const { data: visible, error: visibleError } = await supabase.from("videos")
              .select("id").in("id", candidates).eq("status", "published");
            if (visibleError) throw visibleError;
            const visibleIds = new Set((visible || []).map((row) => row.id));
            ids = candidates.filter((id) => visibleIds.has(id));
          }
        }
        if (active) setPlaylistIds(ids);
      } catch (error) {
        console.warn("Navigation de la grille du profil indisponible :", error);
        if (active) setPlaylistIds([]);
      }
    };
    void loadProfilePlaylist();
    return () => { active = false; };
  }, [source, profileId, profileTab, supabase]);


  const moveInProfilePlaylist = (direction: -1 | 1) => {
    if (showComments || playlistIds.length < 2 || !videoId) return;
    const index = playlistIds.indexOf(videoId);
    const nextId = index < 0 ? null : playlistIds[index + direction];
    if (!nextId) return;
    const query = searchParams.toString();
    router.push(`/videos/${nextId}${query ? `?${query}` : ""}`);
  };

  const handlePlayerTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    didSwipeRef.current = false;
    touchStartY.current = event.touches[0]?.clientY ?? null;
  };

  const handlePlayerTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const startY = touchStartY.current;
    const endY = event.changedTouches[0]?.clientY;
    touchStartY.current = null;
    if (startY === null || endY === undefined) return;
    const delta = startY - endY;
    if (Math.abs(delta) >= 55) {
      didSwipeRef.current = true;
      moveInProfilePlaylist(delta > 0 ? 1 : -1);
    }
  };

  const toggleLike = async () => {
    if (!currentUser) {
      alert("Connecte-toi pour aimer cette vidéo.");
      return;
    }

    if (!video || actionLoading) return;

    setActionLoading(true);

    const previous = isLiked;

    setIsLiked(!previous);
    setLikeCount((count) =>
      Math.max(0, count + (previous ? -1 : 1))
    );

    try {
      const result = previous
        ? await supabase
            .from("video_likes")
            .delete()
            .eq("video_id", video.id)
            .eq("user_id", currentUser.id)
        : await supabase.from("video_likes").insert({
            video_id: video.id,
            user_id: currentUser.id,
          });

      if (result.error) throw result.error;
    } catch (error) {
      console.error("Erreur J'aime :", error);
      setIsLiked(previous);
      setLikeCount((count) =>
        Math.max(0, count + (previous ? 1 : -1))
      );
      alert("Impossible de modifier ton J'aime.");
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSave = async () => {
    if (!currentUser) {
      alert("Connecte-toi pour enregistrer cette vidéo.");
      return;
    }

    if (!video || actionLoading) return;

    setActionLoading(true);

    const previous = isSaved;
    setIsSaved(!previous);

    try {
      const result = previous
        ? await supabase
            .from("video_saves")
            .delete()
            .eq("video_id", video.id)
            .eq("user_id", currentUser.id)
        : await supabase.from("video_saves").insert({
            video_id: video.id,
            user_id: currentUser.id,
          });

      if (result.error) throw result.error;
    } catch (error) {
      console.error("Erreur enregistrement :", error);
      setIsSaved(previous);
      alert("Impossible de modifier les vidéos enregistrées.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleShare = async () => {
    try {
      const shareUrl = window.location.href;

      if (navigator.share) {
        await navigator.share({
          title: "Regarde cette vidéo sur Moshi",
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        alert("Lien copié !");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        alert("Impossible de partager cette vidéo.");
      }
    }
  };

  const handleDownload = async () => {
    if (!video?.allow_download) {
      alert("Le téléchargement de cette vidéo est désactivé.");
      return;
    }

    if (downloadLoading) return;

    setDownloadLoading(true);

    try {
      const response = await fetch(downloadUrl, {
        method: "GET",
        cache: "no-store",
      });

      if (response.status === 403) {
        throw new Error(
          "Le créateur a désactivé le téléchargement de cette vidéo."
        );
      }

      if (!response.ok) {
        throw new Error("Téléchargement impossible.");
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = `moshi-video-${video.id}.mp4`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    } catch (error) {
      console.error("Erreur téléchargement :", error);
      alert(
        error instanceof Error
          ? error.message
          : "Impossible de télécharger cette vidéo."
      );
    } finally {
      setDownloadLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-black">
        <Loader2 className="h-10 w-10 animate-spin text-white" />
      </div>
    );
  }

  if (!video || pageError) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-black px-6 text-center text-white">
        <p>{pageError || "Vidéo introuvable ou indisponible."}</p>

        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) { router.back(); return; }
            if (source === "profile" && profileId) { router.replace(`/profile/${profileId}`); return; }
            const conversationId = searchParams.get("conversationId");
            if (source === "message" && conversationId) { router.replace(`/messages/${conversationId}`); return; }
            router.replace("/");
          }}
          className="rounded-full bg-white px-5 py-2 font-semibold text-black"
        >
          Retour
        </button>

        {pageError && (
          <button
            type="button"
            onClick={() => void loadVideo()}
            className="text-sm text-white/70 underline"
          >
            Réessayer
          </button>
        )}
      </div>
    );
  }

  const authorName =
    video.profiles?.username ||
    video.profiles?.full_name ||
    "Utilisateur";

  return (
    <div className="moshi-video-detail relative h-[100dvh] w-full overflow-hidden bg-black" onTouchStart={handlePlayerTouchStart} onTouchEnd={handlePlayerTouchEnd}>
      <header className="pointer-events-none absolute left-0 right-0 top-0 z-30 bg-gradient-to-b from-black/60 to-transparent p-4">
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) { router.back(); return; }
            if (source === "profile" && profileId) { router.replace(`/profile/${profileId}`); return; }
            const conversationId = searchParams.get("conversationId");
            if (source === "message" && conversationId) { router.replace(`/messages/${conversationId}`); return; }
            router.replace("/");
          }}
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white"
          aria-label="Retour"
        >
          <ArrowLeft />
        </button>
      </header>

      <video
        ref={videoRef}
        src={playbackUrl}
        poster={posterUrl}
        preload="auto"
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        loop
        muted={muted}
        playsInline
        controls={false}
        onClick={() => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          void togglePlayback();
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => setPageError("Cette vidéo ne peut pas être lue.")}
      />
      <VideoWatermark username={video.profiles?.username} className="right-3 top-[calc(env(safe-area-inset-top)+14px)]" />

      {!isPlaying && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm">
            <Play size={30} fill="currentColor" />
          </span>
        </div>
      )}

      {source === "profile" && playlistIds.length > 1 && (
        <div className="absolute right-4 top-5 z-30 rounded-full bg-black/45 px-3 py-1 text-[11px] font-semibold text-white/90 backdrop-blur">
          {Math.max(0, playlistIds.indexOf(video.id)) + 1} / {playlistIds.length}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />

      <div className="absolute bottom-24 right-3 z-20 flex flex-col items-center gap-5">
        <div className="mb-2 h-12 w-12 overflow-hidden rounded-full border-2 border-white bg-neutral-800">
          {video.profiles?.avatar_url ? (
            <Image
              src={video.profiles.avatar_url}
              alt={authorName}
              width={48}
              height={48}
              className="h-full w-full object-cover"
              unoptimized
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-bold text-white">
              {authorName.charAt(0).toUpperCase()}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void toggleLike()}
          disabled={actionLoading}
          className="flex flex-col items-center gap-1"
          aria-label="Aimer la vidéo"
        >
          <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white">
            <Heart
              size={22}
              className={
                isLiked
                  ? "fill-[#FF8FB1] text-[#FF8FB1]"
                  : "text-gray-900"
              }
            />
          </div>
          <span className="text-xs font-semibold text-white">
            {likeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowComments(true)}
          className="flex flex-col items-center gap-1"
          aria-label="Voir les commentaires"
        >
          <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white">
            <MessageCircle size={22} className="text-gray-900" />
          </div>
          <span className="text-xs font-semibold text-white">
            {commentCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void toggleSave()}
          disabled={actionLoading}
          className="flex flex-col items-center gap-1"
          aria-label="Enregistrer la vidéo"
        >
          <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white">
            <Bookmark
              size={22}
              className={
                isSaved
                  ? "fill-moshi-purple text-moshi-purple"
                  : "text-gray-900"
              }
            />
          </div>
          <span className="text-xs font-semibold text-white">
            {isSaved ? "Enregistrée" : "Enregistrer"}
          </span>
        </button>

        {video.allow_download && (
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={downloadLoading}
            className="flex flex-col items-center gap-1 disabled:opacity-60"
            aria-label="Télécharger la vidéo"
          >
            <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white">
              {downloadLoading ? (
                <Loader2 size={22} className="animate-spin text-gray-900" />
              ) : (
                <Download size={22} className="text-gray-900" />
              )}
            </div>
            <span className="text-xs font-semibold text-white">
              Télécharger
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleShare()}
          className="flex flex-col items-center gap-1"
          aria-label="Partager la vidéo"
        >
          <div className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-white">
            <Share2 size={22} className="text-gray-900" />
          </div>
          <span className="text-xs font-semibold text-white">
            Partager
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => void toggleSound()}
        className="absolute bottom-24 left-4 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white"
        aria-label={muted ? "Activer le son" : "Couper le son"}
      >
        {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </button>

      <div className="absolute bottom-10 left-4 right-20 z-20 space-y-2">
        <p className="text-base font-bold text-white">@{authorName}</p>

        {video.caption && (
          <p className="text-sm leading-snug text-white/90">
            {video.caption}
          </p>
        )}

        <div className="flex items-center gap-1 pt-2 text-xs text-white/80">
          <Eye size={14} />
          {viewCount} vues
        </div>
      </div>

      {showComments && (
        <CommentsSheet
          videoId={video.id}
          onCommentAdded={() => {
            void loadCommentCount();
          }}
          onClose={() => {
            setShowComments(false);
            void loadCommentCount();
          }}
        />
      )}
    </div>
  );
}
