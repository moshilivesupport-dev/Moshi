
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SellerBadge from "@/components/ui/SellerBadge";
import ArtistBadge from "@/components/ui/ArtistBadge";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Grid3X3,
  Play,
  Share2,
  Wallet,
  Lock,
  Bookmark,
  Heart,
  MoreVertical,
  Trash2,
  Settings,
  MessageCircle,
  Loader2,
  ArrowLeft,
  Ban,
  Radio,
  Users,
  Flag,
  Repeat2,
  FolderHeart,
  BarChart3,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import FollowListModal from "@/components/profile/FollowListModal";

interface ProfileData {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  role: string | null;
  seller_status: string | null;
  artist_status: string | null;
  is_verified: boolean;
}

interface VideoData {
  id: string;
  url: string;
  thumbnail_url: string | null;
  view_count: number;
  like_count: number;
  caption: string | null;
  status: string | null;
  user_id: string | null;
}

type ProfileTab = "videos" | "private" | "saved" | "liked" | "reposted";
type FollowListType = "followers" | "following";
type ProfileLive = { id: string; title: string | null; viewer_count: number | null };

interface ProfileViewProps {
  profile: ProfileData;
  isOwnProfile: boolean;
}

function formatNumber(num: number): string {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 })
    .format(Math.max(0, Number(num) || 0))
    .replace(/\u00a0/g, " ");
}

function getVideoPlaybackUrl(videoId: string): string {
  return `/api/videos/${encodeURIComponent(videoId)}`;
}

export default function ProfileView({
  profile,
  isOwnProfile,
}: ProfileViewProps) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const searchParams = useSearchParams();

  const returnToLiveId = searchParams.get("returnToLive");

  const fallbackHref = returnToLiveId
    ? `/live/${encodeURIComponent(returnToLiveId)}`
    : "/";

  const [activeTab, setActiveTab] = useState<ProfileTab>("videos");
  const [bioExpanded, setBioExpanded] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [activeLive, setActiveLive] = useState<ProfileLive | null>(null);
  const [videos, setVideos] = useState<VideoData[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [messageLoading, setMessageLoading] = useState(false);
  const [followListType, setFollowListType] =
    useState<FollowListType | null>(null);

  const [isBlocked, setIsBlocked] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);
  const [blockStatusLoading, setBlockStatusLoading] = useState(true);

  const [stats, setStats] = useState({
    followers_count: 0,
    following_count: 0,
    total_likes: 0,
  });

  // Retour corrigé : ne dépend plus de document.referrer.
  const handleProfileBack = () => {
    if (returnToLiveId) {
      router.replace(fallbackHref);
      return;
    }

    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }

    router.replace("/");
  };

  useEffect(() => {
    let active = true;
    const loadActiveLive = async () => {
      const { data, error } = await supabase.from("lives")
        .select("id,title,viewer_count").eq("host_id", profile.id).eq("status", "live")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!active) return;
      if (error) {
        console.warn("Profil : impossible de charger le live actif.", error);
        setActiveLive(null);
      } else {
        setActiveLive(data as ProfileLive | null);
      }
    };
    void loadActiveLive();
    const channel = supabase.channel(`profile-live-${profile.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "lives", filter: `host_id=eq.${profile.id}` }, () => void loadActiveLive())
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [profile.id, supabase]);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      let videoIds: string[] = [];
      let loadedVideos: VideoData[] = [];

      if (activeTab === "videos" || activeTab === "private") {
        if (activeTab === "private" && !isOwnProfile) {
          setVideos([]);
          return;
        }

        const { data, error } = await supabase
          .from("videos")
          .select("id, url, thumbnail_url, view_count, like_count, caption, status, user_id")
          .eq("user_id", profile.id)
          .eq("status", activeTab === "private" ? "hidden" : "published")
          .order("created_at", { ascending: false })
          .limit(60);

        if (error) throw error;

        loadedVideos = (data ?? []) as VideoData[];
      }

      if (activeTab === "saved") {
        if (!isOwnProfile) {
          setVideos([]);
          return;
        }

        const { data, error } = await supabase
          .from("video_saves")
          .select("video_id")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(60);

        if (error) throw error;

        videoIds = (data ?? []).map((item) => item.video_id);
      }

      if (activeTab === "reposted") {
        const { data, error } = await supabase
          .from("video_reposts")
          .select("video_id")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(60);
        if (error) throw error;
        videoIds = (data ?? []).map(item => item.video_id);
      }

      if (activeTab === "liked") {
        const { data, error } = await supabase
          .from("video_likes")
          .select("video_id")
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(60);

        if (error) throw error;

        videoIds = (data ?? []).map((item) => item.video_id);
      }

      if (
        (activeTab === "saved" || activeTab === "liked" || activeTab === "reposted") &&
        videoIds.length > 0
      ) {
        const { data, error } = await supabase
          .from("videos")
          .select("id, url, thumbnail_url, view_count, like_count, caption, status, user_id")
          .in("id", videoIds)
          .eq("status", "published");

        if (error) throw error;

        const videoMap = new Map(
          ((data ?? []) as VideoData[]).map((video) => [
            video.id,
            video,
          ])
        );

        loadedVideos = videoIds
          .map((id) => videoMap.get(id))
          .filter((video): video is VideoData => Boolean(video));
      }

      const videosWithProtectedUrls = loadedVideos.map((video) => ({
        ...video,
        url: getVideoPlaybackUrl(video.id),
      }));

      setVideos(videosWithProtectedUrls);
    } catch (error) {
      console.error("Erreur chargement vidéos du profil :", error);
      setVideos([]);
      setErrorMessage("Impossible de charger ce contenu pour le moment.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, isOwnProfile, profile.id, supabase]);

  const loadStats = useCallback(async () => {
    try {
      const [
        followersResult,
        followingResult,
        likesResult,
      ] = await Promise.all([
        supabase
          .from("follows")
          .select("follower_id", { count: "exact", head: true })
          .eq("following_id", profile.id),

        supabase
          .from("follows")
          .select("following_id", { count: "exact", head: true })
          .eq("follower_id", profile.id),

        supabase
          .from("videos")
          .select("like_count")
          .eq("user_id", profile.id)
          .eq("status", "published"),
      ]);

      if (followersResult.error) throw followersResult.error;
      if (followingResult.error) throw followingResult.error;
      if (likesResult.error) throw likesResult.error;

      const totalLikes = (likesResult.data ?? []).reduce(
        (sum, video) => sum + (video.like_count || 0),
        0
      );

      setStats({
        followers_count: followersResult.count ?? 0,
        following_count: followingResult.count ?? 0,
        total_likes: totalLikes,
      });
    } catch (error) {
      console.error("Erreur chargement statistiques :", error);
    }
  }, [profile.id, supabase]);

  const loadFollowStatus = useCallback(async () => {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setCurrentUserId(null);
      setIsFollowing(false);
      setIsBlocked(false);
      setBlockStatusLoading(false);
      return;
    }

    setCurrentUserId(user.id);

    if (user.id === profile.id) {
      setIsFollowing(false);
      setIsBlocked(false);
      setBlockStatusLoading(false);
      return;
    }

    const [
      followResult,
      blockResult,
    ] = await Promise.all([
      supabase
        .from("follows")
        .select("follower_id")
        .eq("follower_id", user.id)
        .eq("following_id", profile.id)
        .maybeSingle(),

      supabase
        .from("user_blocks")
        .select("id")
        .eq("blocker_id", user.id)
        .eq("blocked_id", profile.id)
        .maybeSingle(),
    ]);

    if (followResult.error) {
      console.error("Erreur vérification abonnement :", followResult.error);
    } else {
      setIsFollowing(Boolean(followResult.data));
    }

    if (blockResult.error) {
      console.error("Erreur vérification blocage :", blockResult.error);
    } else {
      setIsBlocked(Boolean(blockResult.data));
    }

    setBlockStatusLoading(false);
  }, [profile.id, supabase]);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  useEffect(() => {
    void loadStats();
    void loadFollowStatus();
  }, [loadStats, loadFollowStatus]);

  const handleToggleFollow = async () => {
    if (followLoading) return;

    if (!currentUserId) {
      alert("Connectez-vous pour suivre ce profil.");
      router.push("/auth/login");
      return;
    }

    if (currentUserId === profile.id || isBlocked) return;

    setFollowLoading(true);

    try {
      if (isFollowing) {
        const { error } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", currentUserId)
          .eq("following_id", profile.id);

        if (error) throw error;

        setIsFollowing(false);
        await loadStats();
      } else {
        const { error } = await supabase
          .from("follows")
          .insert({
            follower_id: currentUserId,
            following_id: profile.id,
          });

        if (error) {
          if (error.code === "23505") {
            setIsFollowing(true);
            return;
          }

          throw error;
        }

        setIsFollowing(true);
        await loadStats();
      }
    } catch (error) {
      console.error("Erreur abonnement :", error);
      alert("Impossible de modifier votre abonnement pour le moment.");
    } finally {
      setFollowLoading(false);
    }
  };

  const handleToggleBlock = async () => {
    if (blockLoading || blockStatusLoading) return;

    if (!currentUserId) {
      alert("Connectez-vous pour gérer les utilisateurs bloqués.");
      router.push("/auth/login");
      return;
    }

    if (currentUserId === profile.id) return;

    if (
      !confirm(
        isBlocked
          ? `Voulez-vous débloquer ${profile.full_name || profile.username || "cet utilisateur"} ?`
          : `Voulez-vous bloquer ${profile.full_name || profile.username || "cet utilisateur"} ? Il ne pourra plus vous contacter par les fonctionnalités protégées de Moshi.`
      )
    ) {
      return;
    }

    setBlockLoading(true);

    try {
      if (isBlocked) {
        const { error } = await supabase
          .from("user_blocks")
          .delete()
          .eq("blocker_id", currentUserId)
          .eq("blocked_id", profile.id);

        if (error) throw error;

        setIsBlocked(false);
        alert("Utilisateur débloqué.");
      } else {
        const { error } = await supabase
          .from("user_blocks")
          .insert({
            blocker_id: currentUserId,
            blocked_id: profile.id,
          });

        if (error && error.code !== "23505") throw error;

        setIsBlocked(true);
        setIsFollowing(false);

        setStats((current) => ({
          ...current,
          followers_count: Math.max(0, current.followers_count - 1),
        }));

        alert("Utilisateur bloqué.");
      }

      await loadStats();
    } catch (error) {
      console.error("Erreur blocage utilisateur :", error);
      alert(
        "Impossible de modifier le blocage. Vérifiez votre connexion et réessayez."
      );
    } finally {
      setBlockLoading(false);
    }
  };

  const handleSendMessage = async () => {
    if (messageLoading) return;

    if (isBlocked) {
      alert("Débloquez cet utilisateur avant de lui envoyer un message.");
      return;
    }

    setMessageLoading(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        router.push("/auth/login");
        return;
      }

      if (user.id === profile.id) return;

      let timeoutId: number | undefined;
      try {
        const rpcPromise = supabase.rpc("create_conversation", {
          participant_ids: [user.id, profile.id],
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () => reject(new Error("L’ouverture prend trop de temps. Réessaie.")),
            8000
          );
        });
        const { data: conversationId, error: rpcError } = await Promise.race([
          rpcPromise,
          timeoutPromise,
        ]);
        if (rpcError) throw rpcError;
        if (!conversationId) {
          throw new Error("La conversation n'a pas été créée.");
        }
        router.push(`/messages/${conversationId}`);
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      }
    } catch (error) {
      console.error("Erreur ouverture conversation :", error);

      alert(
        error instanceof Error
          ? error.message
          : "Impossible d'ouvrir cette conversation pour le moment."
      );
    } finally {
      setMessageLoading(false);
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    if (!confirm("Supprimer cette vidéo définitivement ?")) return;

    try {
      const { error } = await supabase
        .from("videos")
        .delete()
        .eq("id", videoId)
        .eq("user_id", profile.id);

      if (error) throw error;

      setVideos((current) =>
        current.filter((video) => video.id !== videoId)
      );

      setMenuOpenId(null);
      void loadStats();
    } catch (error) {
      console.error("Erreur suppression vidéo :", error);
      alert("Erreur lors de la suppression.");
    }
  };

  const handleTogglePrivate = async (video: VideoData) => {
    const nextStatus =
      video.status === "hidden" ? "published" : "hidden";

    try {
      const { error } = await supabase
        .from("videos")
        .update({ status: nextStatus })
        .eq("id", video.id)
        .eq("user_id", profile.id);

      if (error) throw error;

      setVideos((current) =>
        current.filter((item) => item.id !== video.id)
      );

      setMenuOpenId(null);
    } catch (error) {
      console.error("Erreur modification visibilité :", error);
      alert("Impossible de modifier la visibilité de cette vidéo.");
    }
  };

  const handleUnsaveVideo = async (videoId: string) => {
    try {
      const { error } = await supabase
        .from("video_saves")
        .delete()
        .eq("video_id", videoId)
        .eq("user_id", profile.id);

      if (error) throw error;

      setVideos((current) =>
        current.filter((video) => video.id !== videoId)
      );

      setMenuOpenId(null);
    } catch (error) {
      console.error("Erreur retrait favori :", error);
      alert("Impossible de retirer cette vidéo des favoris.");
    }
  };

  const name = profile.full_name || profile.username || "Utilisateur";
  const handle = profile.username ? `@${profile.username}` : "";

  const isVendeur = profile.seller_status === "approved";
  const isArtist = profile.artist_status === "approved";

  const isAdmin = profile.role === "admin";
  // Le rôle admin est vérifié côté serveur via admin_users : ne pas laisser
  // un ancien flag is_verified=false masquer le badge du compte administrateur.
  const isVerified = profile.is_verified === true || isAdmin;

  const tabs: {
    id: ProfileTab | "collections";
    label: string;
    icon: typeof Grid3X3;
  }[] = [
    { id: "videos", label: "Vidéos", icon: Grid3X3 },
    { id: "private", label: "Privé", icon: Lock },
    { id: "saved", label: "Favoris", icon: Bookmark },
    { id: "collections", label: "Collections", icon: FolderHeart },
    { id: "liked", label: "J'aime", icon: Heart },
    { id: "reposted", label: "Republiées", icon: Repeat2 },
  ];

  const emptyMessages: Record<ProfileTab, string> = {
    videos: "Aucune vidéo publiée",
    private: "Aucune vidéo privée",
    saved: "Aucune vidéo enregistrée",
    liked: "Aucune vidéo aimée",
    reposted: "Aucune vidéo republiée",
  };

  return (
    <>
      <div className="min-h-[100dvh] bg-moshi-bg pb-[calc(140px+env(safe-area-inset-bottom))] text-moshi-text">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-gray-100 bg-white/90 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2 backdrop-blur-xl">
          <button
            type="button"
            onClick={handleProfileBack}
            aria-label="Retour à la page précédente"
            className="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-moshi-purple hover:bg-white/70 active:scale-95 transition"
          >
            <ArrowLeft className="h-5 w-5" />
            {returnToLiveId ? "Retour au live" : "Retour"}
          </button>

          <div className="flex gap-2">
            {isOwnProfile && (
              <>
                <Link
                  href="/settings"
                  aria-label="Paramètres"
                  title="Paramètres"
                  className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center"
                >
                  <Settings className="w-5 h-5 text-moshi-purple" />
                </Link>

                <Link
                  href="/wallet"
                  aria-label="Mon portefeuille"
                  className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center"
                >
                  <Wallet className="w-5 h-5 text-moshi-purple" />
                </Link>
              </>
            )}

            <button
              type="button"
              aria-label="Partager le profil"
              onClick={() => {
                if (
                  typeof navigator !== "undefined" &&
                  navigator.share
                ) {
                  void navigator
                    .share({
                      title: name,
                      url: window.location.href,
                    })
                    .catch(() => undefined);
                } else if (typeof navigator !== "undefined") {
                  void navigator.clipboard?.writeText(window.location.href);
                  alert("Lien du profil copié.");
                }
              }}
              className="w-10 h-10 rounded-full bg-white shadow-sm flex items-center justify-center"
            >
              <Share2 className="w-5 h-5 text-moshi-text" />
            </button>
            {!isOwnProfile && (
              <div className="relative">
                <button type="button" aria-label="Plus d’options" onClick={() => setProfileMenuOpen(v => !v)} className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm"><MoreVertical className="h-5 w-5 text-gray-700" /></button>
                {profileMenuOpen && <div className="absolute right-0 top-12 z-40 w-48 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
                  <Link href={`/support/report-problem?userId=${profile.id}`} onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2 px-4 py-3 text-sm font-semibold text-gray-700"><Flag className="h-4 w-4 text-orange-500" /> Signaler</Link>
                  <button type="button" onClick={() => { setProfileMenuOpen(false); void handleToggleBlock(); }} className="flex w-full items-center gap-2 border-t border-gray-100 px-4 py-3 text-left text-sm font-semibold text-red-600"><Ban className="h-4 w-4" /> {isBlocked ? "Débloquer" : "Bloquer"}</button>
                </div>}
              </div>
            )}
          </div>
        </header>

        <div className="px-4 flex items-start justify-between mb-4 mt-2">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h1 className="text-2xl font-bold">{name}</h1>
              {isVerified && <VerifiedBadge size={22} />}

              {isAdmin && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                  ADMIN
                </span>
              )}

              {isVendeur && <SellerBadge size="md" />}
              {isArtist && <ArtistBadge size="md" />}
            </div>

            <div className="mt-0.5">
              <p className="text-sm text-moshi-text/60">{handle}</p>
            </div>
          </div>

          <div className="relative h-24 w-24 shrink-0 rounded-full bg-gradient-to-br from-[#FF8FB1] via-[#9D7BEA] to-[#60A5FA] p-[3px] shadow-sm">
            <div className="w-full h-full rounded-full overflow-hidden border-2 border-white bg-gray-100">
              {profile.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt={name}
                  width={80}
                  height={80}
                  className="w-full h-full object-cover"
                  unoptimized
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-2xl font-bold text-moshi-purple">
                  {name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            {activeLive && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-rose-500 px-3 py-0.5 text-[9px] font-extrabold text-white shadow-sm">LIVE</span>}
          </div>
        </div>

        <div className="mx-4 mb-4 grid grid-cols-3 rounded-2xl border border-gray-100 bg-white px-2 py-3 shadow-sm">
          <button
            type="button"
            onClick={() => setFollowListType("followers")}
            className="text-center"
            aria-label="Voir les abonnés"
          >
            <p className="text-lg font-bold">
              {formatNumber(stats.followers_count)}
            </p>
            <p className="text-[11px] font-medium text-gray-500">Abonnés</p>
          </button>

          <button
            type="button"
            onClick={() => setFollowListType("following")}
            className="text-center"
            aria-label="Voir les abonnements"
          >
            <p className="text-lg font-bold">
              {formatNumber(stats.following_count)}
            </p>
            <p className="text-[11px] font-medium text-gray-500">Abonnements</p>
          </button>

          <div className="text-center">
            <p className="text-lg font-bold">
              {formatNumber(stats.total_likes)}
            </p>
            <p className="text-xs text-moshi-text/60">J'aime</p>
          </div>
        </div>

        {profile.bio && (
          <div className="mb-4 px-4">
            <p className={`whitespace-pre-wrap text-sm leading-relaxed ${bioExpanded ? "" : "line-clamp-3"}`}>{profile.bio}</p>
            {profile.bio.length > 110 && <button type="button" onClick={() => setBioExpanded(v => !v)} className="mt-1 text-xs font-bold text-moshi-purple">{bioExpanded ? "Voir moins" : "Voir plus"}</button>}
          </div>
        )}

        {activeLive && (
          <div className="mx-4 mb-4 overflow-hidden rounded-2xl border border-purple-100 bg-white shadow-sm">
            <div className="flex items-center gap-3 p-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl moshi-gradient text-white"><Radio className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><p className="flex items-center gap-1.5 text-xs font-extrabold text-rose-600"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> EN DIRECT MAINTENANT</p><p className="mt-1 truncate text-sm font-bold text-gray-900">{activeLive.title || "Live en direct"}</p><p className="mt-1 flex items-center gap-1 text-[11px] text-gray-500"><Users className="h-3 w-3" />{Number(activeLive.viewer_count || 0).toLocaleString("fr-FR")} spectateurs</p></div>
              <Link href={`/live/${activeLive.id}`} className="moshi-gradient rounded-full px-4 py-2 text-xs font-bold text-white">Rejoindre</Link>
            </div>
          </div>
        )}

        {!isOwnProfile && (
          <div className="px-4 mb-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFollow()}
              disabled={followLoading || isBlocked}
              className={`flex-1 min-w-[100px] rounded-full py-3 text-sm font-bold transition-all disabled:opacity-60 ${
                isFollowing
                  ? "bg-gray-100 text-gray-800 border border-gray-300"
                  : "moshi-gradient text-white shadow-sm"
              }`}
            >
              {followLoading
                ? "Patientez..."
                : isFollowing
                  ? "Abonné ✓"
                  : "Suivre"}
            </button>

            <button
              type="button"
              onClick={() => void handleSendMessage()}
              disabled={messageLoading || isBlocked}
              className="flex-1 min-w-[100px] rounded-full py-3 text-sm font-bold border border-moshi-purple text-moshi-purple bg-white flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {messageLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
              {messageLoading ? "Ouverture..." : "Message"}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleBlock()}
              disabled={blockLoading || blockStatusLoading}
              className={`rounded-full px-4 py-3 text-sm font-semibold border flex items-center justify-center gap-2 disabled:opacity-60 ${
                isBlocked
                  ? "border-red-200 bg-red-50 text-red-600"
                  : "border-gray-200 bg-white text-gray-600"
              }`}
              aria-label={
                isBlocked
                  ? "Débloquer cet utilisateur"
                  : "Bloquer cet utilisateur"
              }
            >
              {blockLoading || blockStatusLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Ban className="w-4 h-4" />
              )}
              {blockStatusLoading
                ? "..."
                : blockLoading
                  ? "Patientez"
                  : isBlocked
                    ? "Débloquer"
                    : "Bloquer"}
            </button>
          </div>
        )}

        {isOwnProfile && (
          <div className={`mb-4 grid gap-2 px-4 ${isVendeur || isArtist ? "grid-cols-2" : "grid-cols-1"}`}>
            <Link href="/profile/edit" className="moshi-gradient flex items-center justify-center rounded-full py-3 text-sm font-bold text-white shadow-sm">Modifier le profil</Link>
            <Link href="/profile/collections" className="flex items-center justify-center gap-2 rounded-full border border-purple-200 bg-white py-3 text-sm font-bold text-moshi-purple"><FolderHeart size={16}/> Collections</Link>
            {isVendeur && <Link href="/seller/products" className="flex items-center justify-center rounded-full border border-purple-200 bg-white py-3 text-sm font-bold text-moshi-purple">Ma boutique</Link>}
            {isOwnProfile && !isAdmin && !isArtist && <Link href="/artist/apply" className="flex items-center justify-center gap-2 rounded-full border border-pink-200 bg-white py-3 text-sm font-bold text-pink-600"><Sparkles size={16}/> {profile.artist_status === "pending" ? "Demande en cours" : profile.artist_status === "rejected" ? "Renvoyer candidature" : "Devenir Artiste"}</Link>}
            {isOwnProfile && isArtist && <Link href="/artist/apply" className="flex items-center justify-center gap-2 rounded-full border border-pink-200 bg-white py-3 text-sm font-bold text-pink-600"><Sparkles size={16}/> Espace Artiste</Link>}
          </div>
        )}

        <div className="sticky top-[60px] z-20 flex border-b border-gray-100 bg-white/95 shadow-sm backdrop-blur">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = tab.id !== "collections" && activeTab === tab.id;

            const disabled =
              !isOwnProfile &&
              (tab.id === "private" || tab.id === "saved" || tab.id === "collections");

            if (disabled) return null;

            const tabClassName = `flex-1 min-w-0 py-3 flex flex-col items-center justify-center gap-1 border-b-2 text-[10px] font-semibold transition-colors ${
              selected
                ? "border-moshi-purple text-moshi-purple"
                : "border-transparent text-gray-400"
            }`;

            if (tab.id === "collections") {
              return (
                <Link
                  key={tab.id}
                  href="/profile/collections"
                  aria-label="Collections"
                  className={tabClassName}
                >
                  <Icon className="h-5 w-5" /><span>{tab.label}</span>
                </Link>
              );
            }

            return (
              <button
                key={tab.id}
                type="button"
                aria-label={tab.label}
                aria-pressed={selected}
                onClick={() => { if (tab.id !== "collections") setActiveTab(tab.id); }}
                className={tabClassName}
              >
                <Icon className="h-5 w-5" /><span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-3 gap-1 p-1">
            {[1,2,3,4,5,6].map(n => <div key={n} className="aspect-square animate-pulse rounded-xl bg-gray-200" />)}
          </div>
        ) : errorMessage ? (
          <div className="flex flex-col items-center justify-center py-20 px-6">
            <p className="text-sm text-center text-red-500">
              {errorMessage}
            </p>

            <button
              type="button"
              onClick={() => void loadVideos()}
              className="mt-4 rounded-full bg-moshi-purple px-5 py-2 text-sm font-semibold text-white"
            >
              Réessayer
            </button>
          </div>
        ) : videos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            {activeTab === "private" ? (
              <Lock className="w-10 h-10 text-gray-300" />
            ) : activeTab === "saved" ? (
              <Bookmark className="w-10 h-10 text-gray-300" />
            ) : activeTab === "liked" ? (
              <Heart className="w-10 h-10 text-gray-300" />
            ) : (
              <Play className="w-10 h-10 text-gray-300" />
            )}

            <p className="text-sm text-moshi-text/60">
              {emptyMessages[activeTab]}
            </p>

            {isOwnProfile && activeTab === "videos" && (
              <Link
                href="/create"
                className="moshi-gradient text-white font-bold px-6 py-2.5 rounded-full text-sm"
              >
                Publier ma première vidéo
              </Link>
            )}
          </div>
        ) : (
          <div className="mx-auto grid w-full max-w-7xl grid-cols-3 gap-1 p-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 lg:gap-3 lg:p-4">
            {videos.map((video, index) => (
              <div
                key={video.id}
                className="relative aspect-[9/16] bg-gray-900 overflow-hidden rounded-lg"
              >
                <Link
                  href={`/videos/${video.id}?source=profile&profileId=${encodeURIComponent(profile.id)}&tab=${activeTab}&index=${index}`}
                  aria-label={`Lire la vidéo ${index + 1} du profil`}
                  className="absolute inset-0 block"
                >
                  {video.thumbnail_url ? (
                    <img
                      src={video.thumbnail_url.startsWith(`thumbnails/${video.user_id}/`)
                        ? `/api/videos/${encodeURIComponent(video.id)}?thumbnail=1`
                        : video.thumbnail_url}
                      alt={video.caption || "Aperçu de la vidéo"}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={(event) => { event.currentTarget.style.display = "none"; }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#201638] to-[#09090B] text-white/70">
                      <Play className="h-8 w-8" />
                    </div>
                  )}
                </Link>

                <div className="absolute bottom-1 left-1 flex items-center gap-1 text-white text-xs font-semibold drop-shadow-md pointer-events-none">
                  <Play className="w-3 h-3 fill-white" />
                  {formatNumber(video.view_count || 0)}
                </div>

                {isOwnProfile && (
                  <div className="absolute top-1 right-1 z-20">
                    <button
                      type="button"
                      onClick={() =>
                        setMenuOpenId(
                          menuOpenId === video.id ? null : video.id
                        )
                      }
                      aria-label="Options vidéo"
                      className="w-7 h-7 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white"
                    >
                      <MoreVertical size={14} />
                    </button>

                    {menuOpenId === video.id && (
                      <>
                        <button
                          type="button"
                          aria-label="Fermer le menu"
                          className="fixed inset-0 z-30 cursor-default"
                          onClick={() => setMenuOpenId(null)}
                        />

                        <div className="absolute top-9 right-0 z-40 bg-white rounded-xl shadow-xl overflow-hidden min-w-[170px]">
                          {(activeTab === "videos" || activeTab === "private") && (
                            <Link
                              href={`/videos/${video.id}/analytics`}
                              onClick={() => setMenuOpenId(null)}
                              className="flex items-center gap-2 px-4 py-3 text-violet-700 hover:bg-violet-50 w-full text-left text-xs font-semibold"
                            >
                              <BarChart3 size={14} />
                              Statistiques
                            </Link>
                          )}
                          {(activeTab === "videos" ||
                            activeTab === "private") && (
                            <button
                              type="button"
                              onClick={() => void handleTogglePrivate(video)}
                              className="flex items-center gap-2 px-4 py-3 text-gray-700 hover:bg-gray-50 w-full text-left text-xs font-semibold"
                            >
                              <Lock size={14} />
                              {video.status === "hidden"
                                ? "Rendre public"
                                : "Rendre privé"}
                            </button>
                          )}

                          {activeTab === "saved" && (
                            <button
                              type="button"
                              onClick={() => void handleUnsaveVideo(video.id)}
                              className="flex items-center gap-2 px-4 py-3 text-gray-700 hover:bg-gray-50 w-full text-left text-xs font-semibold"
                            >
                              <Bookmark size={14} />
                              Retirer des favoris
                            </button>
                          )}

                          {(activeTab === "videos" ||
                            activeTab === "private") && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteVideo(video.id)}
                              className="flex items-center gap-2 px-4 py-3 text-red-500 hover:bg-red-50 w-full text-left text-xs font-semibold"
                            >
                              <Trash2 size={14} />
                              Supprimer
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {followListType && (
        <FollowListModal
          profileId={profile.id}
          type={followListType}
          onClose={() => setFollowListType(null)}
        />
      )}
    </>
  );
}