"use client";

import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import {
  Heart,
  MessageCircle,
  Radio,
  Bookmark,
  Pause,
  Share2,
  Plus,
  Check,
  Music2,
  ArrowLeft,
  Play,
} from "lucide-react";
import { motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import CommentsSheet from "@/components/video/CommentsSheet";
import SendToSheet from "@/components/video/SendToSheet";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SellerBadge from "@/components/ui/SellerBadge";

interface FeedItem {
  id: string;
  type: "video" | "live";
  url: string;
  thumbnail_url?: string | null;
  sound_id?: string | null;
  sound_title?: string | null;
  live_id?: string | null;
  has_story?: boolean;
  caption: string | null;
  like_count: number;
  comment_count: number;
  share_count?: number;
  save_count?: number;
  sponsored?: boolean;
  promotion_id?: string;

  subtitle_segments?: {start:number;end:number;text:string}[];
  viewer_count?: number;
  allow_download: boolean;
  user_id: string;
  profiles: {
    username: string | null;
    avatar_url: string | null;
    full_name: string | null;
    country?: string | null;
    is_verified?: boolean;
    role?: string | null;
    seller_status?: string | null;
  } | null;
}

interface HomeFeedProps {
  mode?: "forYou" | "following" | "community" | "live";
}

function formatNumber(num: number): string {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 })
    .format(Math.max(0, Number(num) || 0))
    .replace(/\u00a0/g, " ");
}

function renderCaption(caption: string): ReactNode[] {
  const parts = caption.split(/(#[\p{L}\p{N}_]+|@[\p{L}\p{N}_.-]+)/gu);
  return parts.map((part, index) => {
    if (/^#[\p{L}\p{N}_]+$/u.test(part)) {
      const tag = part.slice(1);
      return <Link key={tag + "-" + index} href={"/hashtag/" + encodeURIComponent(tag.toLocaleLowerCase())} onClick={event => event.stopPropagation()} className="font-bold text-white hover:text-white">{part}</Link>;
    }
    if (/^@[\p{L}\p{N}_.-]+$/u.test(part)) {
      return <Link key={part + "-" + index} href={"/search?q=" + encodeURIComponent(part.slice(1))} onClick={event => event.stopPropagation()} className="font-bold text-white hover:text-white">{part}</Link>;
    }
    return <span key={"text-" + index}>{part}</span>;
  });
}

function FeedVideo({
  item,
  onQualifiedView,
  onDoubleTap,
  onNotInterested,
  onSave,
  onReport,
  onSwipeProfile,
  children,
}: {
  item: FeedItem;
  onQualifiedView: (videoId: string) => void;
  onDoubleTap: () => void;
  onNotInterested: () => void;
  onSave: () => void;
  onReport: () => void;
  onSwipeProfile: () => void;
  children?: ReactNode;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const firstGestureRef = useRef(false);
  const audioGestureUnlockedRef = useRef(false);
  const userMutedPreferenceRef = useRef(false);

  const [isVisible, setIsVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [activeSubtitle, setActiveSubtitle] = useState("");
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);
  const [subtitlesVisible, setSubtitlesVisible] = useState(true);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const { settings } = useMoshiSettings();
  const [isWifi, setIsWifi] = useState(false);
  const canAutoPlay = !settings.dataSaver && settings.autoplay !== "never" &&
    (settings.autoplay === "always" || (settings.autoplay === "wifi" && isWifi));

  useEffect(() => {
    try {
      const savedPreference = localStorage.getItem("moshi:feed:muted");
      userMutedPreferenceRef.current = savedPreference !== null;
      setIsMuted(savedPreference === null ? true : savedPreference !== "false");
    } catch {
      userMutedPreferenceRef.current = false;
      setIsMuted(true);
    }
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = isMuted;
  }, [isMuted, isVisible]);

  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget & { type?: string } }).connection;
    const updateNetwork = () => setIsWifi(!connection || connection.type === "wifi");
    updateNetwork();
    connection?.addEventListener("change", updateNetwork);
    return () => connection?.removeEventListener("change", updateNetwork);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(
          entry.isIntersecting && entry.intersectionRatio >= 0.6
        );
      },
      {
        threshold: [0, 0.25, 0.5, 0.6, 0.75, 1],
      }
    );

    observer.observe(section);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (viewTimerRef.current) {
      clearTimeout(viewTimerRef.current);
      viewTimerRef.current = null;
    }

    if (!isVisible) return;

    viewTimerRef.current = setTimeout(() => {
      onQualifiedView(item.id);
      viewTimerRef.current = null;
    }, 2000);

    return () => {
      if (viewTimerRef.current) {
        clearTimeout(viewTimerRef.current);
        viewTimerRef.current = null;
      }
    };
  }, [isVisible, item.id, onQualifiedView]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!isVisible || isPaused || !canAutoPlay) {
      video.pause();
      return;
    }

    let cancelled = false;

    const play = async () => {
      try {
        video.muted = isMuted;
        await video.play();
      } catch (error) {
        if (
          !cancelled &&
          error instanceof Error &&
          error.name !== "AbortError"
        ) {
          if (error.name === "NotAllowedError") setAudioBlocked(true);
          console.info(
            "Le navigateur attend une interaction pour autoriser le son."
          );
        }
      }
    };

    void play();

    return () => {
      cancelled = true;
      video.pause();
    };
  }, [isVisible, isPaused, canAutoPlay, isMuted]);

  useEffect(() => {
    const video = videoRef.current;

    return () => {
      if (viewTimerRef.current) {
        clearTimeout(viewTimerRef.current);
      }

      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
      }
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);

      video?.pause();
    };
  }, []);

  const handlePointerDown = (
    event: React.PointerEvent<HTMLElement>
  ) => {
    if ((event.target as HTMLElement).closest("button, a, input")) return;

    const video = videoRef.current;
    if (!video) return;

    // Le premier toucher de chaque vidéo sert de geste de déverrouillage audio sur Safari.
    if (!audioGestureUnlockedRef.current) {
      audioGestureUnlockedRef.current = true;
      setAudioBlocked(false);
      firstGestureRef.current = true;
      if (isMuted && !userMutedPreferenceRef.current) {
        video.muted = false;
        setIsMuted(false);
        try { localStorage.setItem("moshi:feed:muted", "false"); } catch { /* stockage privé */ }
      } else {
        video.muted = isMuted;
      }
      if (isVisible) {
        void video.play().catch((error) => {
          console.info("Lecture vidéo après interaction :", error);
        });
      }
    }
  };

  const handleVideoClick = (
    event: React.MouseEvent<HTMLElement>
  ) => {
    if ((event.target as HTMLElement).closest("button, a, input")) return;

    if (firstGestureRef.current) {
      firstGestureRef.current = false;
      return;
    }

    if (tapTimerRef.current) {
      clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
      onDoubleTap();
      return;
    }

    tapTimerRef.current = setTimeout(() => {
      setIsPaused((previous) => !previous);
      tapTimerRef.current = null;
    }, 250);
  };

  return (
    <section
      ref={sectionRef}
      className="moshi-video relative w-full overflow-hidden bg-black"
      onTouchStart={event => { touchStartXRef.current = event.touches[0]?.clientX ?? null; }}
      onTouchEnd={event => { const start = touchStartXRef.current; const end = event.changedTouches[0]?.clientX; touchStartXRef.current = null; if (start !== null && end !== undefined && start - end > 80) { event.stopPropagation(); onSwipeProfile(); } }}
      onPointerDown={event => {
        handlePointerDown(event);
        if (!(event.target as HTMLElement).closest("button, a, input")) {
          if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = setTimeout(() => setQuickMenuOpen(true), 550);
        }
      }}
      onPointerUp={() => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); }}
      onPointerCancel={() => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); }}
      onPointerLeave={() => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); }}
      onClick={handleVideoClick}
      onContextMenu={event => { event.preventDefault(); setQuickMenuOpen(value => !value); }}
      style={{
        height: "100%",
        minHeight: "100%",
        scrollSnapAlign: "start",
        cursor: "pointer",
      }}
    >
      <video
        ref={videoRef}
        src={item.url}
        poster={item.thumbnail_url || undefined}
        className="absolute inset-0 h-full w-full object-cover"
        loop
        playsInline
        autoPlay={canAutoPlay}
        preload={settings.dataSaver ? "none" : isVisible ? "auto" : "metadata"}
        onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={event => { const time=event.currentTarget.currentTime; const segment=item.subtitle_segments?.find(s=>time>=s.start&&time<s.end); setActiveSubtitle(segment?.text || ""); setProgress(time); }}
        onError={(event) => {
          console.warn(
            "Erreur de chargement vidéo :",
            event.currentTarget.error
          );
          setPlaybackError(true);
        }}
      />



      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[42%] bg-gradient-to-t from-black/25 via-black/10 to-transparent" />
      {audioBlocked && !audioGestureUnlockedRef.current && isVisible && <div className="pointer-events-none absolute right-3 top-[calc(env(safe-area-inset-top)+68px)] z-30 rounded-full bg-black/25 px-3 py-1.5 text-[11px] font-semibold text-white shadow-md">Touche pour activer le son</div>}


      {quickMenuOpen && <div className="fixed inset-x-0 bottom-0 z-50 rounded-t-[28px] border border-[var(--moshi-border)] bg-white p-5 pb-[calc(24px+env(safe-area-inset-bottom))] text-[var(--moshi-text)] shadow-2xl" onPointerDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><p className="text-sm font-extrabold">Options vidéo</p><button type="button" onClick={()=>setQuickMenuOpen(false)} className="rounded-full bg-gray-100 px-3 py-1.5 text-xs text-gray-700">Fermer</button></div>
        <button type="button" onClick={()=>{onNotInterested();setQuickMenuOpen(false);}} className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-gray-50">Pas intéressé(e)</button>
        <div className="my-2 flex items-center justify-between gap-1"><span className="text-xs text-gray-500">Vitesse</span>{[0.5,1,1.5,2].map(rate=><button key={rate} type="button" onClick={()=>{setPlaybackRate(rate);if(videoRef.current)videoRef.current.playbackRate=rate;}} className={playbackRate===rate?"rounded-lg moshi-gradient px-2 py-1 text-xs font-bold text-white":"rounded-lg bg-gray-100 px-2 py-1 text-xs text-gray-700"}>{rate}x</button>)}</div>
        <button type="button" onClick={()=>{setSubtitlesVisible(value=>!value);setQuickMenuOpen(false);}} className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-gray-50">Sous-titres : {subtitlesVisible?"Masquer":"Afficher"}</button>
        <button type="button" onClick={()=>{onSave();setQuickMenuOpen(false);}} className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-white/10">Enregistrer</button>
        <button type="button" onClick={()=>{onReport();setQuickMenuOpen(false);}} className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-white/10">Signaler</button>
      </div>}
      {playbackError && isVisible && <div className="absolute inset-x-6 top-1/2 z-30 -translate-y-1/2 rounded-2xl bg-white/90 p-4 text-center text-gray-900 shadow-lg"><p className="mb-3 text-sm font-semibold">Lecture momentanément indisponible</p><button type="button" onClick={event=>{event.stopPropagation();setPlaybackError(false);videoRef.current?.load();void videoRef.current?.play().catch(()=>setPlaybackError(true));}} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-black">Réessayer</button></div>}
      {subtitlesVisible && activeSubtitle && isVisible && <div className="pointer-events-none absolute bottom-[34%] left-1/2 z-20 max-w-[78%] -translate-x-1/2 rounded-xl bg-black/20 px-3 py-2 text-center text-sm font-semibold text-white shadow-lg backdrop-blur-sm">{activeSubtitle}</div>}

      {duration > 0 && <div className="absolute inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 px-2">
        {scrubbing && <p className="mb-1 text-center text-[10px] font-bold text-white">{Math.floor(progress/60)}:{String(Math.floor(progress%60)).padStart(2,"0")} / {Math.floor(duration/60)}:{String(Math.floor(duration%60)).padStart(2,"0")}</p>}
        <input aria-label="Progression vidéo" type="range" min="0" max={duration} step="0.1" value={Math.min(progress,duration)} onPointerDown={event=>{event.stopPropagation();setScrubbing(true);}} onPointerUp={()=>setScrubbing(false)} onPointerCancel={()=>setScrubbing(false)} onChange={event=>{const value=Number(event.target.value);setProgress(value);if(videoRef.current)videoRef.current.currentTime=value;}} className={scrubbing?"h-[6px] w-full cursor-pointer accent-[var(--moshi-accent-mid)]":"h-[3px] w-full cursor-pointer accent-white"}/>
      </div>}

      {isPaused && isVisible && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Pause size={30} fill="currentColor" />
          </div>
        </div>
      )}

      {children}
    </section>
  );
}

export default function HomeFeed({
  mode = "forYou",
}: HomeFeedProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [items, setItems] = useState<FeedItem[]>([]);
  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const refreshTouchRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [pendingLikes, setPendingLikes] = useState<Record<string, boolean>>({});
  const pendingLikeIdsRef = useRef<Set<string>>(new Set());

  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [followingCreators, setFollowingCreators] = useState<Record<string, boolean>>({});
  const [pendingSaves, setPendingSaves] = useState<Record<string, boolean>>({});
  const pendingSaveIdsRef = useRef<Set<string>>(new Set());

  const [currentUser, setCurrentUser] = useState<{ id: string } | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);

  const [emptyMessage, setEmptyMessage] = useState(
    "Aucune vidéo pour le moment"
  );

  const [activeCommentsVideoId, setActiveCommentsVideoId] =
    useState<string | null>(null);
  const [activeShareVideoId, setActiveShareVideoId] = useState<string | null>(null);
  const [activeSoundItem, setActiveSoundItem] = useState<FeedItem | null>(null);
  const [activeSound, setActiveSound] = useState<{ id: string; title: string; artist: string | null; audio_url: string | null; duration: number | null; usage_count: number | null } | null>(null);
  const [soundFavorite, setSoundFavorite] = useState(false);
  const [soundBusy, setSoundBusy] = useState(false);
  const [soundLoading, setSoundLoading] = useState(false);
  const [soundError, setSoundError] = useState("");
  const [communitySelectedVideoId, setCommunitySelectedVideoId] = useState<string | null>(null);
  const communityGridRef = useRef<HTMLDivElement | null>(null);
  const communityGridPositionRef = useRef(0);

  const loadRequestRef = useRef(0);
  const viewsInFlightRef = useRef<Set<string>>(new Set());
  const viewedVideosRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    const getUser = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (error) throw error;

        if (!cancelled) {
          setCurrentUser(user ? { id: user.id } : null);
          setAuthLoaded(true);
        }
      } catch (error) {
        console.error("Erreur récupération utilisateur :", error);

        if (!cancelled) {
          setCurrentUser(null);
          setAuthLoaded(true);
        }
      }
    };

    void getUser();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  const registerVideoView = useCallback(
    async (videoId: string) => {
      if (!currentUser) return;
      if (viewedVideosRef.current.has(videoId)) return;
      if (viewsInFlightRef.current.has(videoId)) return;

      const videoExists = items.some(
        (item) => item.id === videoId && item.type === "video"
      );

      if (!videoExists) return;

      viewsInFlightRef.current.add(videoId);

      try {
        const { error } = await supabase.rpc("increment_video_view", {
          vid_id: videoId,
        });

        if (error) throw error;

        viewedVideosRef.current.add(videoId);
        const viewedItem = items.find(item => item.id === videoId);
        if (viewedItem?.promotion_id) {
          const response = await fetch("/api/promotions/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ promotionId: viewedItem.promotion_id, eventType: "view" }) });
          if (!response.ok) console.warn("Vue sponsorisée non comptabilisée.");
        }
        const { error: historyError } = await supabase.from("video_view_history").upsert({
          user_id: currentUser.id,
          video_id: videoId,
          viewed_at: new Date().toISOString(),
        });
        if (historyError) console.warn("Historique de visionnage non synchronisé :", historyError);
      } catch (error) {
        console.error("Erreur comptabilisation vue vidéo :", error);
      } finally {
        viewsInFlightRef.current.delete(videoId);
      }
    },
    [supabase, currentUser, items]
  );

  useEffect(() => {
    let active = true;
    const loadFollowing = async () => {
      if (!currentUser) { setFollowingCreators({}); return; }
      const { data, error } = await supabase.from("follows").select("following_id").eq("follower_id", currentUser.id);
      if (error) { console.warn("État des abonnements indisponible :", error); return; }
      if (active) {
        const next: Record<string, boolean> = {};
        (data || []).forEach(row => { next[row.following_id] = true; });
        setFollowingCreators(next);
      }
    };
    void loadFollowing();
    return () => { active = false; };
  }, [supabase, currentUser]);

  const loadFeed = useCallback(async () => {
    if (!authLoaded) return;

    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setLoadError(false);

    try {
      let followedIds: string[] | null = null;

      if (mode === "following") {
        if (!currentUser) {
          setItems([]);
          setLiked({});
          setSaved({});
          setEmptyMessage(
            "Connecte-toi pour voir les vidéos des comptes que tu suis."
          );
          return;
        }

        const { data: follows, error: followsError } = await supabase
          .from("follows")
          .select("following_id")
          .eq("follower_id", currentUser.id);

        if (followsError) throw followsError;

        followedIds = [
          ...new Set(
            (follows || []).map((follow) => follow.following_id)
          ),
        ];

        if (followedIds.length === 0) {
          setItems([]);
          setLiked({});
          setSaved({});
          setEmptyMessage(
            "Tu ne suis encore aucun compte. Découvre des créateurs et abonne-toi pour voir leurs vidéos ici."
          );
          return;
        }
      }

      let communityCountry: string | null = null;
      let communityCity: string | null = null;
      if (mode === "community" && currentUser) {
        const { data: me, error: meError } = await supabase.from("profiles").select("country,city").eq("id", currentUser.id).maybeSingle();
        if (meError) throw meError;
        communityCountry = me?.country || null;
        communityCity = me?.city || null;
      }

      let videosQuery = supabase
        .from("videos")
        .select(
          "id, url, thumbnail_url, sound_id, caption, like_count, comment_count, share_count, user_id, created_at, allow_download, product_id, subtitle_segments"
        )
        .eq("status", "published")
        .eq("is_public", true)
        .is("product_id", null)
        .order("created_at", { ascending: false })
        .limit(30);

      if (followedIds) {
        videosQuery = videosQuery.in("user_id", followedIds);
      }

      const { data: recentVideosData, error: recentVideosError } = await videosQuery;
      if (recentVideosError) throw recentVideosError;

      // Pour toi tire directement dans l'ensemble des vidéos publiques publiées,
      // en excluant les contenus Boutique. Le tirage est renouvelé à chaque chargement.
      let feedVideoRows = recentVideosData || [];
      if (mode === "forYou") {
        const { data: randomVideos, error: randomVideosError } = await supabase.rpc(
          "get_random_public_videos",
          { p_limit: 100 }
        );
        if (randomVideosError) throw randomVideosError;
        feedVideoRows = (randomVideos || []) as typeof feedVideoRows;
      }

      if (mode === "following" && followedIds?.length) {
        const { data: repostRows, error: repostError } = await supabase.from("video_reposts").select("video_id").in("user_id", followedIds).order("created_at", { ascending: false }).limit(30);
        if (repostError) throw repostError;
        const repostIds = [...new Set((repostRows || []).map(row => row.video_id))];
        if (repostIds.length) {
          const { data: repostedVideos, error: repostedVideosError } = await supabase.from("videos").select("id,url,thumbnail_url,sound_id,caption,like_count,comment_count,share_count,user_id,created_at,allow_download,product_id,subtitle_segments").in("id", repostIds).eq("status","published").eq("is_public",true).is("product_id",null);
          if (repostedVideosError) throw repostedVideosError;
          const existingIds = new Set(feedVideoRows.map(video => video.id));
          feedVideoRows = [...feedVideoRows, ...(repostedVideos || []).filter(video => !existingIds.has(video.id))];
        }
      }

      const excludedIds = new Set<string>();
      if (currentUser && mode === "forYou") {
        // L'historique de visionnage ne retire plus les vidéos du fil :
        // les contenus publics peuvent réapparaître dans un nouvel ordre aléatoire.
        const { data: hiddenRows, error: hiddenError } = await supabase
          .from("video_hidden")
          .select("video_id")
          .eq("user_id", currentUser.id);
        if (hiddenError) throw hiddenError;
        (hiddenRows || []).forEach(row => excludedIds.add(row.video_id));
      }
      let promotedIds = new Set<string>();
      let promotionMap = new Map<string,string>();
      if (mode === "forYou") {
        const { data: campaigns, error: campaignError } = await supabase.rpc("get_active_video_promotions");
        if (campaignError) console.warn("Campagnes sponsorisées indisponibles :", campaignError);
        const campaignRows = (campaigns || []) as { video_id: string; promotion_id: string }[];
        promotedIds = new Set(campaignRows.map(campaign => campaign.video_id));
        promotionMap = new Map(campaignRows.map(campaign => [campaign.video_id,campaign.promotion_id]));
        const promotedVideoIds = campaignRows.map(campaign => campaign.video_id);
        if (promotedVideoIds.length) {
          const { data: promotedVideos, error: promotedVideosError } = await supabase.from("videos").select("id,url,thumbnail_url,sound_id,caption,like_count,comment_count,share_count,user_id,created_at,allow_download,product_id,subtitle_segments").in("id", promotedVideoIds).eq("status","published").eq("is_public",true).is("product_id",null);
          if (promotedVideosError) throw promotedVideosError;
          const existingIds = new Set(feedVideoRows.map(video => video.id));
          feedVideoRows = [...feedVideoRows, ...(promotedVideos || []).filter(video => !existingIds.has(video.id))];
        }
      }
      let communityVideos = feedVideoRows.filter(video => !excludedIds.has(video.id));
      if (mode === "following") communityVideos.sort((a,b) => new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
      if (mode === "community") {
        if (!communityCountry) communityVideos = [];
        else {
          const westAfrica = ["Togo","TG","Benin","BJ","Ghana","GH","Côte d’Ivoire","CI","Burkina Faso","BF","Niger","NE","Nigeria","NG","Senegal","SN","Mali","ML","Guinea","GN","Liberia","LR","Sierra Leone","SL","Gambia","GM"];
          const countries = [...new Set([communityCountry, ...westAfrica])];
          const { data: communityProfiles, error: cpError } = await supabase.from("profiles").select("id,country,city").in("country", countries);
          if (cpError) throw cpError;
          const cityIds = new Set((communityProfiles || []).filter(p => communityCity && p.country === communityCountry && p.city === communityCity).map(p => p.id));
          const countryIds = new Set((communityProfiles || []).filter(p => p.country === communityCountry).map(p => p.id));
          const regionalIds = new Set((communityProfiles || []).map(p => p.id));
          communityVideos = communityVideos.filter(v => regionalIds.has(v.user_id));
          communityVideos.sort((a,b) => Number(cityIds.has(b.user_id))-Number(cityIds.has(a.user_id)) || Number(countryIds.has(b.user_id))-Number(countryIds.has(a.user_id)) || Math.random()-0.5);
        }
      }

      let livesQuery = supabase
        .from("lives")
        .select("id, title, host_id, viewer_count, mode")
        .eq("status", "live");

      if (followedIds) {
        livesQuery = livesQuery.in("host_id", followedIds);
      }

      const { data: livesData, error: livesError } = await livesQuery;

      if (livesError) throw livesError;
      const livePlaybackMap = new Map<string,string>();
      const liveIds = (livesData || []).map(live => live.id);
      if (liveIds.length) {
        const { data: sessions, error: sessionsError } = await supabase.from("live_sessions").select("live_id,playback_url,created_at").in("live_id",liveIds).order("created_at",{ascending:false});
        if (sessionsError) console.warn("Aperçus des lives indisponibles :",sessionsError);
        (sessions || []).forEach(session => { if (!livePlaybackMap.has(session.live_id) && session.playback_url) livePlaybackMap.set(session.live_id,session.playback_url); });
      }

      const userIds = [
        ...(livesData || []).map((live) => live.host_id),
        ...feedVideoRows.map((video) => video.user_id),
      ];

      const uniqueIds = [...new Set(userIds)];
      const profilesMap: Record<string, FeedItem["profiles"]> = {};
      const storyCreatorIds = new Set<string>();
      if (uniqueIds.length > 0) {
        const { data: activeStories, error: storiesError } = await supabase.from("stories").select("user_id").in("user_id", uniqueIds).gt("expires_at", new Date().toISOString());
        if (storiesError) console.warn("Anneaux de stories indisponibles :", storiesError);
        (activeStories || []).forEach(story => storyCreatorIds.add(story.user_id));
      }

      if (uniqueIds.length > 0) {
        const { data: profiles, error } = await supabase
          .from("profiles")
          .select("id, username, avatar_url, full_name, country, is_verified, role, seller_status")
          .in("id", uniqueIds);

        if (error) throw error;

        (profiles || []).forEach((profile) => {
          profilesMap[profile.id] = profile;
        });
      }

      const { data: saveCountRows, error: saveCountError } = await supabase.rpc("get_video_save_counts", { p_video_ids: communityVideos.map(video => video.id) });
      if (saveCountError) console.warn("Compteurs d’enregistrements indisponibles :", saveCountError);
      const saveCountMap = new Map(((saveCountRows || []) as {video_id:string;save_count:number}[]).map(row => [row.video_id,Number(row.save_count)]));

      const soundIds = [...new Set(communityVideos.map(video => video.sound_id).filter((id): id is string => !!id))];
      const soundMap = new Map<string,string>();
      if (soundIds.length) {
        const { data: sounds, error: soundsError } = await supabase.from("sounds").select("id,title,artist").in("id",soundIds);
        if (soundsError) console.warn("Titres des sons indisponibles :", soundsError);
        (sounds || []).forEach(sound => soundMap.set(sound.id, [sound.title,sound.artist].filter(Boolean).join(" · ")));
      }

      const videos: FeedItem[] = (communityVideos || []).map((video) => ({
        id: video.id,
        type: "video",
        url: `/api/videos/${encodeURIComponent(video.id)}`,
        thumbnail_url: video.thumbnail_url?.startsWith(`thumbnails/${video.user_id}/`) ? `/api/videos/${encodeURIComponent(video.id)}?thumbnail=1` : video.thumbnail_url || null,
        sound_id: video.sound_id || null,
        sound_title: video.sound_id ? soundMap.get(video.sound_id) || null : null,
        live_id: (livesData || []).find(live => live.host_id === video.user_id)?.id || null,
        has_story: storyCreatorIds.has(video.user_id),
        caption: video.caption,
        like_count: video.like_count || 0,
        comment_count: video.comment_count || 0,
        share_count: Number(video.share_count || 0),
        save_count: saveCountMap.get(video.id) || 0,
        sponsored: promotedIds.has(video.id),
        promotion_id: promotionMap.get(video.id),
        subtitle_segments: Array.isArray(video.subtitle_segments) ? video.subtitle_segments : [],
        allow_download: video.allow_download === true,
        user_id: video.user_id,
        profiles: profilesMap[video.user_id] || null,
      }));

      const lives: FeedItem[] = (livesData || []).map((live) => ({
        id: live.id,
        type: "live",
        url: livePlaybackMap.get(live.id) || "",
        caption: live.title,
        viewer_count: Number(live.viewer_count || 0),
        like_count: 0,
        comment_count: 0,
        allow_download: false,
        user_id: live.host_id,
        profiles: profilesMap[live.host_id] || null,
      }));

      if (requestId !== loadRequestRef.current) return;

      const feedVideos = mode === "forYou" ? [...videos] : videos;

      if (mode === "forYou") {
        // Tirage aléatoire renouvelé à chaque actualisation, sans classement fixe par popularité.
        for (let index = feedVideos.length - 1; index > 0; index--) {
          const swap = Math.floor(Math.random() * (index + 1));
          [feedVideos[index], feedVideos[swap]] = [feedVideos[swap], feedVideos[index]];
        }
      }

      // Répartir les lives dans le fil sans les placer en première position
      // et éviter deux lives consécutifs lorsque des vidéos sont disponibles.
      const mixedFeed = mode === "live" ? [] : [...feedVideos];
      const shuffledLives = [...lives].sort(() => Math.random() - 0.5);
      for (const live of shuffledLives) {
        if (mixedFeed.length === 0) continue;
        const availableSlots = Array.from(
          { length: mixedFeed.length + 1 },
          (_, index) => index
        ).filter((index) =>
          (mixedFeed.length === 0 || index > 0) &&
          mixedFeed[index - 1]?.type !== "live" &&
          mixedFeed[index]?.type !== "live"
        );
        const slot = availableSlots.length
          ? availableSlots[Math.floor(Math.random() * availableSlots.length)]
          : mixedFeed.length;
        mixedFeed.splice(slot, 0, live);
      }
      setItems(mode === "live" ? lives : mixedFeed);

      if (currentUser) {
        const videoIds = videos.map((video) => video.id);

        if (videoIds.length > 0) {
          const { data: likes, error } = await supabase
            .from("video_likes")
            .select("video_id")
            .eq("user_id", currentUser.id)
            .in("video_id", videoIds);

          if (error) throw error;

          if (requestId !== loadRequestRef.current) return;

          const map: Record<string, boolean> = {};

          (likes || []).forEach((like) => {
            map[like.video_id] = true;
          });

          setLiked(map);

          const { data: saves, error: savesError } = await supabase
            .from("video_saves")
            .select("video_id")
            .eq("user_id", currentUser.id)
            .in("video_id", videoIds);

          if (savesError) throw savesError;

          if (requestId !== loadRequestRef.current) return;

          const savedMap: Record<string, boolean> = {};

          (saves || []).forEach((save) => {
            savedMap[save.video_id] = true;
          });

          setSaved(savedMap);
        } else {
          setLiked({});
          setSaved({});
        }
      } else {
        setLiked({});
        setSaved({});
      }

      setEmptyMessage(
        mode === "following"
          ? "Les comptes que tu suis n'ont pas encore publié de vidéo ou lancé de live."
          : "Aucune vidéo pour le moment"
      );
    } catch (error) {
      console.error("Erreur chargement du fil :", error);

      if (requestId === loadRequestRef.current && mode === "forYou") {
        // Repli indépendant de l'algorithme recommandé : vidéos publiques récentes.
        try {
          const { data: randomRows, error: randomError } = await supabase.rpc(
            "get_random_public_videos",
            { p_limit: 100 }
          );
          if (randomError) throw randomError;
          const safeRows = (randomRows || []) as Array<{
            id: string; url: string; thumbnail_url: string | null; sound_id: string | null;
            caption: string | null; like_count: number | null; comment_count: number | null;
            share_count: number | null; user_id: string; created_at: string;
            allow_download: boolean | null; product_id: string | null; subtitle_segments: unknown;
          }>;
          const ids = [...new Set(safeRows.map(row => row.user_id))];
          const { data: profiles, error: profilesError } = ids.length
            ? await supabase.from("profiles").select("id,username,avatar_url,full_name,country,is_verified,role,seller_status").in("id", ids)
            : { data: [], error: null };
          if (profilesError) throw profilesError;
          const profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
          const fallbackItems: FeedItem[] = safeRows.map(row => ({
            id: row.id,
            type: "video",
            url: `/api/videos/${encodeURIComponent(row.id)}`,
            thumbnail_url: row.thumbnail_url?.startsWith(`thumbnails/${row.user_id}/`) ? `/api/videos/${encodeURIComponent(row.id)}?thumbnail=1` : row.thumbnail_url || null,
            sound_id: row.sound_id || null,
            caption: row.caption,
            like_count: Number(row.like_count || 0),
            comment_count: Number(row.comment_count || 0),
            share_count: Number(row.share_count || 0),
            save_count: 0,
            subtitle_segments: Array.isArray(row.subtitle_segments) ? row.subtitle_segments : [],
            allow_download: row.allow_download === true,
            user_id: row.user_id,
            profiles: profileMap.get(row.user_id) || null,
          }));
          if (requestId !== loadRequestRef.current) return;
          setItems(fallbackItems);
          setLiked({});
          setSaved({});
          setEmptyMessage("Les recommandations sont temporairement indisponibles. Voici les vidéos publiques les plus récentes.");
          setLoadError(false);
        } catch (fallbackError) {
          console.error("Repli du fil Pour toi indisponible :", fallbackError);
          if (requestId === loadRequestRef.current) {
            setItems([]);
            setEmptyMessage("Impossible de charger le fil. Vérifie ta connexion puis réessaie.");
            setLoadError(true);
          }
        }
      } else if (requestId === loadRequestRef.current) {
        setEmptyMessage("Impossible de charger le fil. Vérifie ta connexion puis réessaie.");
        setLoadError(true);
      }
    } finally {
      if (requestId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [supabase, currentUser, authLoaded, mode]);

  useEffect(() => {
    void loadFeed();

    return () => {
      loadRequestRef.current += 1;
    };
  }, [loadFeed]);

  useEffect(() => {
    if (mode === "community" && !communitySelectedVideoId && communityGridRef.current) {
      communityGridRef.current.scrollTop = communityGridPositionRef.current;
    }
  }, [mode, communitySelectedVideoId, items.length]);

  useEffect(() => {
    const element = feedScrollRef.current;
    if (!element) return;
    const key = "moshi:feed:scroll:" + mode;
    const saved = sessionStorage.getItem(key);
    if (saved) element.scrollTop = Number(saved) || 0;
    const persist = () => sessionStorage.setItem(key, String(element.scrollTop));
    element.addEventListener("scroll", persist, { passive: true });
    return () => {
      persist();
      element.removeEventListener("scroll", persist);
    };
  }, [mode, items.length]);

  useEffect(() => {
    const channel = supabase
      .channel(`moshi-feed-counts-${mode}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "videos",
        },
        (payload) => {
          const updated = payload.new as {
            id?: string;
            like_count?: number;
            comment_count?: number;
            view_count?: number;
            status?: string;
          };

          if (!updated.id) return;

          if (updated.status && updated.status !== "published") {
            setItems((previous) =>
              previous.filter(
                (item) =>
                  item.type !== "video" || item.id !== updated.id
              )
            );
            return;
          }

          setItems((previous) =>
            previous.map((item) => {
              if (item.type !== "video" || item.id !== updated.id) {
                return item;
              }

              return {
                ...item,
                like_count:
                  typeof updated.like_count === "number"
                    ? updated.like_count
                    : item.like_count,
                comment_count:
                  typeof updated.comment_count === "number"
                    ? updated.comment_count
                    : item.comment_count,
              };
            })
          );
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn(
            "Synchronisation des compteurs momentanément indisponible."
          );
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, mode]);

  // NOUVEAU : réception en temps réel des nouvelles vidéos publiées.
  useEffect(() => {
    let cancelled = false;

    const channel = supabase
      .channel(`moshi-new-videos-${mode}-${currentUser?.id ?? "guest"}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "videos",
        },
        async (payload) => {
          const video = payload.new as {
            id?: string;
            user_id?: string;
            status?: string;
            caption?: string | null;
            like_count?: number;
            comment_count?: number;
            share_count?: number;
            allow_download?: boolean;
          };

          if (
            !video.id ||
            !video.user_id ||
            video.status !== "published"
          ) {
            return;
          }

          if (mode === "following") {
            if (!currentUser) return;

            const { data: follow, error: followError } = await supabase
              .from("follows")
              .select("following_id")
              .eq("follower_id", currentUser.id)
              .eq("following_id", video.user_id)
              .maybeSingle();

            if (followError) {
              console.warn(
                "Vérification abonnement impossible :",
                followError
              );
              return;
            }

            if (!follow) return;
          }

          const { data: profile, error: profileError } = await supabase
            .from("profiles")
            .select("username, avatar_url, full_name, country")
            .eq("id", video.user_id)
            .maybeSingle();

          if (cancelled) return;

          if (profileError) {
            console.warn(
              "Profil du créateur indisponible :",
              profileError
            );
          }

          const newItem: FeedItem = {
            id: video.id,
            type: "video",
            url: `/api/videos/${encodeURIComponent(video.id)}`,
            caption: video.caption ?? null,
            like_count: Number(video.like_count ?? 0),
            comment_count: Number(video.comment_count ?? 0),
            share_count: Number(video.share_count ?? 0),
            allow_download: video.allow_download === true,
            user_id: video.user_id,
            profiles: profile ?? null,
          };

          setItems((previous) => {
            if (previous.some((item) => item.id === newItem.id)) {
              return previous;
            }

            return [newItem, ...previous];
          });

          setEmptyMessage("Aucune vidéo pour le moment");
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn(
            "Réception des nouvelles vidéos momentanément indisponible."
          );
        }
      });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [supabase, mode, currentUser]);

  useEffect(() => {
    if (!currentUser) return;

    const channel = supabase
      .channel(`moshi-user-likes-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "video_likes",
          filter: `user_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = payload.new as { video_id?: string };

          if (!row.video_id) return;

          setLiked((previous) => ({
            ...previous,
            [row.video_id as string]: true,
          }));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "video_likes",
          filter: `user_id=eq.${currentUser.id}`,
        },
        (payload) => {
          const row = payload.old as { video_id?: string };

          if (!row.video_id) return;

          setLiked((previous) => ({
            ...previous,
            [row.video_id as string]: false,
          }));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentUser]);

  const toggleLike = async (videoId: string) => {
    if (!currentUser || pendingLikeIdsRef.current.has(videoId)) return;
    pendingLikeIdsRef.current.add(videoId);

    const wasLiked = !!liked[videoId];

    setPendingLikes((previous) => ({
      ...previous,
      [videoId]: true,
    }));

    setLiked((previous) => ({
      ...previous,
      [videoId]: !wasLiked,
    }));

    setItems((previous) =>
      previous.map((item) =>
        item.id === videoId && item.type === "video"
          ? {
              ...item,
              like_count: Math.max(
                0,
                item.like_count + (wasLiked ? -1 : 1)
              ),
            }
          : item
      )
    );

    try {
      if (wasLiked) {
        const { error } = await supabase
          .from("video_likes")
          .delete()
          .eq("video_id", videoId)
          .eq("user_id", currentUser.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("video_likes")
          .upsert(
            { video_id: videoId, user_id: currentUser.id },
            { onConflict: "video_id,user_id", ignoreDuplicates: true }
          );

        if (error) throw error;
      }
      if (!wasLiked) {
        const likedItem = items.find(item => item.id === videoId);
        if (likedItem?.promotion_id) {
          const response = await fetch("/api/promotions/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ promotionId: likedItem.promotion_id, eventType: "like" }) });
          if (!response.ok) console.warn("J’aime sponsorisé non comptabilisé.");
        }
      }
    } catch (error) {
      console.error("Erreur J'aime :", error);

      setLiked((previous) => ({
        ...previous,
        [videoId]: wasLiked,
      }));

      setItems((previous) =>
        previous.map((item) =>
          item.id === videoId && item.type === "video"
            ? {
                ...item,
                like_count: Math.max(
                  0,
                  item.like_count + (wasLiked ? 1 : -1)
                ),
              }
            : item
        )
      );
    } finally {
      pendingLikeIdsRef.current.delete(videoId);
      setPendingLikes((previous) => ({
        ...previous,
        [videoId]: false,
      }));
    }
  };

  const toggleSave = async (videoId: string) => {
    if (!currentUser || pendingSaveIdsRef.current.has(videoId)) return;
    pendingSaveIdsRef.current.add(videoId);

    const wasSaved = !!saved[videoId];

    setPendingSaves((previous) => ({
      ...previous,
      [videoId]: true,
    }));

    setSaved((previous) => ({
      ...previous,
      [videoId]: !wasSaved,
    }));
    setItems(previous => previous.map(item => item.id === videoId && item.type === "video" ? { ...item, save_count: Math.max(0, (item.save_count || 0) + (wasSaved ? -1 : 1)) } : item));

    try {
      if (wasSaved) {
        const { error } = await supabase
          .from("video_saves")
          .delete()
          .eq("video_id", videoId)
          .eq("user_id", currentUser.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("video_saves")
          .upsert(
            { video_id: videoId, user_id: currentUser.id },
            { onConflict: "video_id,user_id", ignoreDuplicates: true }
          );

        if (error) throw error;
      }
    } catch (error) {
      console.error("Erreur enregistrement favori :", error);

      setSaved((previous) => ({
        ...previous,
        [videoId]: wasSaved,
      }));
      setItems(previous => previous.map(item => item.id === videoId && item.type === "video" ? { ...item, save_count: Math.max(0, (item.save_count || 0) + (wasSaved ? 1 : -1)) } : item));
    } finally {
      pendingSaveIdsRef.current.delete(videoId);
      setPendingSaves((previous) => ({
        ...previous,
        [videoId]: false,
      }));
    }
  };

  const openSoundActions = async (item: FeedItem) => {
    setActiveSoundItem(item); setActiveSound(null); setSoundFavorite(false); setSoundError("");
    if (!item.sound_id) return;
    setSoundLoading(true);
    try {
      const [{ data: sound, error: soundError }, auth] = await Promise.all([
        supabase.from("sounds").select("id,title,artist,audio_url,duration,usage_count").eq("id", item.sound_id).maybeSingle(),
        supabase.auth.getUser(),
      ]);
      if (soundError) throw soundError;
      if (!sound) { setSoundError("Ce son n’est plus disponible."); return; }
      setActiveSound(sound);
      if (auth.data.user) {
        const { data: favorite, error: favoriteError } = await supabase.from("sound_favorites").select("sound_id").eq("sound_id", sound.id).eq("user_id", auth.data.user.id).maybeSingle();
        if (favoriteError) console.warn("État favori du son indisponible :", favoriteError);
        setSoundFavorite(!!favorite);
      }
    } catch (error) {
      console.error("Ouverture des actions du son :", error);
      setSoundError("Impossible de charger les informations de ce son.");
    } finally { setSoundLoading(false); }
  };

  const toggleSoundFavorite = async () => {
    if (!activeSound || soundBusy) return;
    if (!currentUser) { router.push("/auth/login"); return; }
    const wasFavorite = soundFavorite;
    setSoundBusy(true); setSoundFavorite(!wasFavorite); setSoundError("");
    try {
      const result = wasFavorite
        ? await supabase.from("sound_favorites").delete().eq("sound_id", activeSound.id).eq("user_id", currentUser.id)
        : await supabase.from("sound_favorites").insert({ sound_id: activeSound.id, user_id: currentUser.id });
      if (result.error) throw result.error;
    } catch (error) {
      console.error("Favori du son :", error); setSoundFavorite(wasFavorite);
      setSoundError("Impossible de modifier ce favori. Réessaie.");
    } finally { setSoundBusy(false); }
  };

  const hideFromFeed = async (videoId: string) => {
    if (!currentUser) return;
    const { error } = await supabase.from("video_hidden").upsert({ video_id: videoId, user_id: currentUser.id, reason: "not_interested" });
    if (error) { console.error("Masquage vidéo :", error); return; }
    setItems(previous => previous.filter(item => item.id !== videoId));
  };

  const toggleFollowCreator = async (creatorId: string) => {
    if (!currentUser || currentUser.id === creatorId) return;
    const wasFollowing = !!followingCreators[creatorId];
    setFollowingCreators(previous => ({ ...previous, [creatorId]: !wasFollowing }));
    try {
      const result = wasFollowing
        ? await supabase.from("follows").delete().eq("follower_id", currentUser.id).eq("following_id", creatorId)
        : await supabase.from("follows").insert({ follower_id: currentUser.id, following_id: creatorId });
      if (result.error) throw result.error;
    } catch (error) {
      console.error("Modification abonnement :", error);
      setFollowingCreators(previous => ({ ...previous, [creatorId]: wasFollowing }));
    }
  };

  const handleCommentAdded = useCallback(
    async (videoId: string) => {
      const { data, error } = await supabase
        .from("videos")
        .select("comment_count")
        .eq("id", videoId)
        .single();

      if (error) {
        console.error(
          "Actualisation du compteur commentaires :",
          error
        );
        return;
      }

      setItems((previous) =>
        previous.map((item) =>
          item.id === videoId && item.type === "video"
            ? {
                ...item,
                comment_count: Number(data.comment_count || 0),
              }
            : item
        )
      );
    },
    [supabase]
  );

  if (loading) {
    if (mode === "community") return <div className="h-[100dvh] overflow-hidden bg-[var(--moshi-bg)] px-2 pb-28 pt-[calc(66px+env(safe-area-inset-top))]"><div className="columns-2 gap-2">{Array.from({length:8},(_,i)=><div key={i} className="mb-2 break-inside-avoid overflow-hidden rounded-xl bg-white p-1.5 shadow-sm"><div className={`w-full animate-pulse rounded-lg bg-[#E9E3F7] ${i%3===0?"h-64":i%3===1?"h-44":"h-52"}`}/><div className="mt-2 h-3 w-4/5 animate-pulse rounded bg-[#E9E3F7]"/><div className="mt-2 h-6 w-full animate-pulse rounded bg-[#F1EDF9]"/></div>)}</div></div>;
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--moshi-bg)]">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#9D7BEA] border-t-transparent" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-[var(--moshi-bg)] px-6 text-center">
        <p className="max-w-sm font-medium leading-relaxed text-gray-500">
          {emptyMessage}
        </p>

        {mode === "following" && !currentUser && (
          <Link
            href="/login"
            className="moshi-gradient mt-5 rounded-full px-6 py-3 text-sm font-bold text-white"
          >
            Se connecter
          </Link>
        )}
        {loadError && <button type="button" onClick={() => void loadFeed()} className="moshi-gradient mt-5 rounded-full px-6 py-3 text-sm font-bold text-white">Réessayer</button>}
        {mode === "community" && (
          <Link href="/search" className="moshi-gradient mt-5 rounded-full px-6 py-3 text-sm font-bold text-white">Découvrir</Link>
        )}
        {mode === "following" && currentUser && <Link href="/search" className="moshi-gradient mt-5 rounded-full px-6 py-3 text-sm font-bold text-white">Découvrir</Link>}
      </div>
    );
  }

  if (mode === "community" && !communitySelectedVideoId) {
    return (
      <div ref={communityGridRef} className="fixed inset-x-0 bottom-0 top-[calc(58px+env(safe-area-inset-top))] z-0 overflow-y-auto overscroll-y-contain bg-[var(--moshi-bg)] px-2 pb-[calc(112px+env(safe-area-inset-bottom))] pt-2" onTouchStart={event=>{refreshTouchRef.current=event.touches[0]?.clientY??null;}} onTouchEnd={event=>{const start=refreshTouchRef.current;const end=event.changedTouches[0]?.clientY;refreshTouchRef.current=null;if(start!==null&&end!==undefined&&end-start>85&&(communityGridRef.current?.scrollTop||0)<8)void loadFeed();}}>
        <div className="columns-2 gap-2">
          {items.filter(item=>item.type==="video").map(item=><button key={item.id} type="button" onClick={()=>{communityGridPositionRef.current=communityGridRef.current?.scrollTop||0;setCommunitySelectedVideoId(item.id);}} className="mb-2 block w-full break-inside-avoid overflow-hidden rounded-[10px] bg-white p-1.5 text-left text-[var(--moshi-text)] shadow-[0_2px_8px_rgba(30,27,75,0.07)]">
            <div className="relative overflow-hidden rounded-lg bg-[#E9E3F7]" style={{aspectRatio:"3 / 4"}}>
              {item.thumbnail_url ? <img src={item.thumbnail_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover"/> : <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#E9E3F7] to-[#DCD3F1]"><Play size={30} className="text-[#514B78]"/></div>}
              <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm"><Play size={15} fill="currentColor"/></span>
            </div>
            {item.caption && <p className="mt-1.5 line-clamp-2 px-0.5 text-[12px] font-medium leading-snug">{item.caption}</p>}
            <div className="mt-2 flex min-w-0 items-center gap-1.5 px-0.5 pb-0.5">
              <span className="h-6 w-6 shrink-0 overflow-hidden rounded-full bg-[#E9E3F7]">{item.profiles?.avatar_url ? <img src={item.profiles.avatar_url} alt="" className="h-full w-full object-cover"/> : <span className="flex h-full items-center justify-center text-[10px] font-bold">{(item.profiles?.username||"M").slice(0,1).toUpperCase()}</span>}</span>
              <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{item.profiles?.username ? "@"+item.profiles.username : item.profiles?.full_name||"Moshi"}</span>
              <span className="flex shrink-0 items-center gap-0.5 text-[10px] text-[#514B78]"><Heart size={12}/>{formatNumber(item.like_count)}</span>
            </div>
          </button>)}
        </div>
        {loadError && <button type="button" onClick={()=>void loadFeed()} className="mx-auto mt-4 block rounded-full moshi-gradient px-5 py-2 text-sm font-bold text-white">Réessayer</button>}
        {!items.length && <div className="py-16 text-center text-sm text-[#514B78]">Rien à découvrir dans ta communauté pour le moment.<Link href="/search" className="ml-1 font-bold text-[#7657D6]">Découvrir</Link></div>}
      </div>
    );
  }

  return (
    <div
      ref={feedScrollRef}
      onTouchStart={event => { refreshTouchRef.current = event.touches[0]?.clientY ?? null; }}
      onTouchEnd={event => { const start=refreshTouchRef.current;const end=event.changedTouches[0]?.clientY;refreshTouchRef.current=null;if(start!==null&&end!==undefined&&end-start>100&&(feedScrollRef.current?.scrollTop||0)<8)void loadFeed(); }}
      className="moshi-feed fixed left-0 right-0 top-0 z-0 bg-[var(--moshi-bg)]"
      style={{
        height: "100dvh",
        scrollSnapType: "y mandatory",
        overflowY: "auto",
        overscrollBehaviorY: "contain",
        WebkitOverflowScrolling: "touch",
      }}
    >
      {(mode === "community" && communitySelectedVideoId ? items.slice(Math.max(0,items.findIndex(item=>item.id===communitySelectedVideoId))) : items).map((item) => {
        const isLiked = !!liked[item.id];
        const author = item.profiles;
        const authorName =
          author?.username || author?.full_name || "user";

        if (item.type === "live") {
          return (
            <section
              key={item.id}
              className="moshi-video relative flex w-full items-center justify-center overflow-hidden bg-[var(--moshi-surface-muted)]"
              style={{
                height: "100%",
                minHeight: "100%",
                scrollSnapAlign: "start",
              }}
            >
              {item.url && <video src={item.url} muted playsInline autoPlay loop className="absolute inset-0 h-full w-full object-cover opacity-60" />}
              <div className="absolute inset-0 bg-black/45" />
              <Link
                href={`/live/${item.id}`}
                className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center"
              >
                <div className="mb-4 flex h-20 w-20 animate-pulse items-center justify-center rounded-full moshi-gradient shadow-2xl">
                  <Radio size={40} className="text-white" />
                </div>

                <span className="mb-3 flex items-center gap-2 rounded-full moshi-gradient px-4 py-1 text-sm font-bold text-white">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  LIVE
                </span>

                <h2 className="mb-2 text-2xl font-extrabold text-white">
                  {item.caption}
                </h2>

                <p className="font-semibold text-white/80">
                  par @{authorName}
                </p>

                <span className="mb-3 text-xs font-semibold text-white/80">{formatNumber(item.viewer_count || 0)} spectateurs</span>
                <span className="mt-2 rounded-full bg-white px-8 py-3 font-bold text-black shadow-lg">
                  Rejoindre le live
                </span>
              </Link>
            </section>
          );
        }

        return (
          <FeedVideo
            key={item.id}
            item={item}
            onQualifiedView={registerVideoView}
            onDoubleTap={() => {
              if (!liked[item.id]) void toggleLike(item.id);
            }}
            onNotInterested={() => void hideFromFeed(item.id)}
            onSave={() => void toggleSave(item.id)}
            onReport={() => setActiveShareVideoId(item.id)}
            onSwipeProfile={() => router.push("/profile/" + item.user_id)}
          >
            {mode === "community" && communitySelectedVideoId && <button type="button" onClick={event=>{event.stopPropagation();setCommunitySelectedVideoId(null);}} className="absolute left-3 top-[calc(env(safe-area-inset-top)+62px)] z-40 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white shadow-lg backdrop-blur-sm" aria-label="Retour à la communauté"><ArrowLeft size={22}/></button>}
            <div
              className="absolute bottom-[calc(100px+env(safe-area-inset-bottom))] right-[10px] z-20 flex flex-col items-center gap-[10px]"
              onPointerDown={event => event.stopPropagation()}
              aria-label="Actions de la vidéo"
            >
              <div className="relative flex h-[54px] flex-col items-center justify-start">
                <Link href={item.live_id ? "/live/" + item.live_id : "/profile/" + item.user_id} aria-label={"Profil de " + authorName} className={"relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400 p-[2px] " + (item.live_id || item.has_story ? "animate-pulse motion-reduce:animate-none" : "")}>
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-neutral-800">
                    {author?.avatar_url ? <Image src={author.avatar_url} alt={authorName} width={48} height={48} className="h-full w-full object-cover" unoptimized/> : <span className="text-sm font-bold text-white">{authorName.charAt(0).toUpperCase()}</span>}
                  </span>
                </Link>
                {currentUser && currentUser.id !== item.user_id && !followingCreators[item.user_id] && (
                  <button type="button" onClick={() => void toggleFollowCreator(item.user_id)} aria-label="Suivre ce créateur" className="absolute -bottom-1 flex h-5 w-5 items-center justify-center rounded-full moshi-gradient text-white shadow-md"><Plus size={13} strokeWidth={3}/></button>
                )}
              </div>
              <button type="button" onClick={() => void toggleLike(item.id)} disabled={!currentUser || !!pendingLikes[item.id]} className="flex h-[56px] w-12 flex-col items-center justify-start gap-0.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)] disabled:opacity-60" aria-pressed={isLiked} aria-label={isLiked ? "Retirer le J'aime" : "Aimer cette vidéo"}>
                <Heart size={32} strokeWidth={1.8} className={isLiked ? "fill-[var(--moshi-accent-start)] text-[var(--moshi-accent-start)] animate-[moshi-heart-pop_260ms_ease-out]" : "fill-white text-white"}/>
                <span className="text-[12px] font-extrabold leading-none">{formatNumber(item.like_count)}</span>
              </button>
              <button type="button" onClick={() => setActiveCommentsVideoId(item.id)} className="flex h-[56px] w-12 flex-col items-center justify-start gap-0.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]" aria-label="Voir les commentaires">
                <MessageCircle size={31} strokeWidth={1.8} className="fill-white/10"/>
                <span className="text-[12px] font-extrabold leading-none">{formatNumber(item.comment_count)}</span>
              </button>
              <button type="button" onClick={() => void toggleSave(item.id)} disabled={!currentUser || !!pendingSaves[item.id]} className="flex h-[56px] w-12 flex-col items-center justify-start gap-0.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)] disabled:opacity-60" aria-pressed={!!saved[item.id]} aria-label={saved[item.id] ? "Retirer des favoris" : "Ajouter aux favoris"}>
                <Bookmark size={31} strokeWidth={1.8} className={saved[item.id] ? "fill-[var(--moshi-accent-mid)] text-[var(--moshi-accent-mid)]" : "fill-white text-white"}/>
                <span className="text-[12px] font-extrabold leading-none">{formatNumber(item.save_count || 0)}</span>
              </button>
              <button type="button" onClick={() => { if (item.promotion_id) void fetch("/api/promotions/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ promotionId: item.promotion_id, eventType: "click" }) }); setActiveShareVideoId(item.id); }} className="flex h-[56px] w-12 flex-col items-center justify-start gap-0.5 text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]" aria-label="Partager cette vidéo">
                <svg viewBox="0 0 32 32" className="h-8 w-8 fill-white" aria-hidden="true"><path d="M18.2 3.2a1.7 1.7 0 0 0-2.4 2.4l4.1 4.1h-7.1C7 9.7 2.4 14.3 2.4 20.1c0 4.1 2.3 7.6 5.7 9.4-1.5-2.2-2.2-4.6-2.2-7 0-4.8 3.9-8.7 8.7-8.7h5.3l-4.1 4.1a1.7 1.7 0 1 0 2.4 2.4l7.1-7.1a1.7 1.7 0 0 0 0-2.4z"/></svg>
                <span className="text-[12px] font-extrabold leading-none">{formatNumber(item.share_count || 0)}</span>
              </button>
              <button type="button" onPointerDown={event => event.stopPropagation()} onClick={event => { event.preventDefault(); event.stopPropagation(); void openSoundActions(item); }} aria-label="Actions du son de la vidéo" className="mt-0.5 flex h-12 w-12 animate-[spin_8s_linear_infinite] items-center justify-center overflow-hidden rounded-full border-2 border-white/80 bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400 text-white shadow-lg">
                {item.sound_id ? <Music2 size={23}/> : author?.avatar_url ? <Image src={author.avatar_url} alt="" width={48} height={48} className="h-full w-full rounded-full object-cover"/> : <span className="text-lg font-bold">M</span>}
              </button>
            </div>

            <div className="absolute bottom-[calc(112px+env(safe-area-inset-bottom))] left-[14px] right-[78px] z-20 space-y-1.5">
              {item.sponsored && <span className="inline-flex rounded-full bg-black/45 px-2 py-1 text-[10px] font-bold text-white">Sponsorisé</span>}
              <Link
                href={`/profile/${item.user_id}`}
                className="text-[17px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)] hover:underline"
              >
                @{authorName}{" "}
                {(author?.is_verified || author?.role === "admin") && <VerifiedBadge size={17} />}
                {author?.seller_status === "approved" && <SellerBadge size="sm" />} 
              </Link>

              {item.caption && (
                <p className="line-clamp-2 text-[14px] leading-snug text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
                  {renderCaption(item.caption)}
                </p>
              )}
              {item.sound_title && <button type="button" onPointerDown={event => event.stopPropagation()} onClick={event => { event.preventDefault(); event.stopPropagation(); void openSoundActions(item); }} className="flex max-w-full items-center gap-2 overflow-hidden text-left text-xs font-semibold text-white drop-shadow"><span>♫</span><span className="truncate">{item.sound_title}</span></button>}
            </div>
          </FeedVideo>
        );
      })}

      {activeSoundItem && (
        <div className="fixed inset-0 z-[90] flex flex-col justify-end bg-black/55 backdrop-blur-[2px]" onPointerDown={event => event.stopPropagation()} onClick={event => { if (event.target === event.currentTarget) setActiveSoundItem(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="feed-sound-title" className="max-h-[78dvh] overflow-y-auto rounded-t-[28px] border-t border-white/10 bg-[#111014] px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-4 text-white shadow-2xl">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/25"/>
            <header className="mb-5 flex items-center justify-between gap-3"><div><p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Son de la vidéo</p><h2 id="feed-sound-title" className="mt-1 text-lg font-extrabold">Détails du son</h2></div><button type="button" onClick={() => setActiveSoundItem(null)} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl">×</button></header>
            {soundLoading ? <div className="flex items-center justify-center py-10"><span className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-white"/></div> : activeSound ? <>
              <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4"><div className="flex h-16 w-16 shrink-0 animate-[spin_8s_linear_infinite] items-center justify-center rounded-full border-4 border-white/20 bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400"><Music2 size={25}/></div><div className="min-w-0 flex-1"><p className="truncate text-base font-bold">{activeSound.title}</p><p className="mt-1 truncate text-sm text-white/60">{activeSound.artist || "Créateur Moshi"}</p><p className="mt-1 text-[11px] text-white/45">{formatNumber(Number(activeSound.usage_count || 0))} utilisations{activeSound.duration ? " · " + Math.floor(activeSound.duration / 60) + ":" + String(activeSound.duration % 60).padStart(2, "0") : ""}</p></div></div>
              {activeSound.audio_url && <audio controls preload="none" src={activeSound.audio_url} className="mt-3 w-full"/>}
              <button type="button" onClick={() => void toggleSoundFavorite()} disabled={soundBusy} aria-pressed={soundFavorite} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-white/[0.07] px-4 py-4 text-left text-sm font-semibold disabled:opacity-50"><Bookmark size={20} className={soundFavorite ? "fill-pink-400 text-pink-400" : "text-white"}/><span className="flex-1">{soundFavorite ? "Dans mes favoris" : "Ajouter aux favoris"}</span>{soundFavorite && <Check size={18} className="text-pink-400"/>}</button>
              <button type="button" onClick={() => router.push("/create?soundId=" + encodeURIComponent(activeSound.id))} className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 py-4 text-sm font-extrabold"><Plus size={19}/> Utiliser ce son</button>
            </> : !activeSoundItem.sound_id ? <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4"><p className="font-semibold">Audio original de la vidéo</p><p className="mt-1 text-sm leading-relaxed text-white/60">Cette vidéo n’a pas de son séparé dans le catalogue Moshi. Les options de favoris et de réutilisation ne sont donc pas disponibles pour cette piste.</p></div> : <p className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/65">{soundError || "Les informations de ce son ne sont pas disponibles."}</p>}
            {soundError && activeSound && <p role="alert" className="mt-3 text-xs text-rose-300">{soundError}</p>}
          </section>
        </div>
      )}
      {activeShareVideoId && (
        <SendToSheet
          videoId={activeShareVideoId}
          videoUrl={items.find(item => item.id === activeShareVideoId)?.url || ""}
          creatorUsername={items.find(item => item.id === activeShareVideoId)?.profiles?.username || items.find(item => item.id === activeShareVideoId)?.profiles?.full_name || "moshi"}
          isOwner={items.find(item => item.id === activeShareVideoId)?.user_id === currentUser?.id}
          allowDownload={items.find(item => item.id === activeShareVideoId)?.allow_download || false}
          onClose={() => setActiveShareVideoId(null)}
          onShared={() => setItems(previous => previous.map(item => item.id === activeShareVideoId ? {...item, share_count: (item.share_count || 0) + 1} : item))}
          onHide={() => setItems(previous => previous.filter(item => item.id !== activeShareVideoId))}
        />
      )}
      {activeCommentsVideoId && (
        <CommentsSheet
          videoId={activeCommentsVideoId}
          onClose={() => setActiveCommentsVideoId(null)}
          onCommentAdded={handleCommentAdded}
        />
      )}
    </div>
  );
}