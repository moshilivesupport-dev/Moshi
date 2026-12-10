"use client";

import {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
} from "react";
import type { MouseEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import dynamic from "next/dynamic";

import { createClient } from "@/lib/supabase/client";
import LiveModeratorManager from "@/components/live/LiveModeratorManager";

import {
  ShoppingBag,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  UserPlus,
  Users,
  ShieldCheck,
  Music,
  Share2,
  X,
  Package,
  ClipboardList,
  Store,
  Copy,
  Check,
  Settings,
  BarChart3,
  HelpCircle,
  Eye,
  RefreshCw,
} from "lucide-react";

import { cn } from "@/lib/utils";
import GiftPanel from "@/components/live/GiftPanel";
import GiftAnimation from "@/components/live/GiftAnimation";
import Soundboard from "@/components/live/Soundboard";
import LiveInvitePanel from "@/components/live/LiveInvitePanel";
import LiveGuestManager from "@/components/live/LiveGuestManager";
import LiveGuestRequestsPanel from "@/components/live/LiveGuestRequestsPanel";
import LiveMatchPanel, { BoxingGloves } from "@/components/live/LiveMatchPanel";
import LiveTopBar from "@/components/live/LiveTopBar";
import LiveChatFeed from "@/components/live/LiveChatFeed";
import LiveBottomBar from "@/components/live/LiveBottomBar";
import LiveProductCard from "@/components/live/LiveProductCard";
import LiveShopSheet from "@/components/live/LiveShopSheet";
import LiveSettingsSheet from "@/components/live/LiveSettingsSheet";
import LiveHostMoreSheet from "@/components/live/LiveHostMoreSheet";
import LiveInteractSheet from "@/components/live/LiveInteractSheet";
import LiveBeautySheet from "@/components/live/LiveBeautySheet";
import LiveViewersSheet, { type LiveViewer } from "@/components/live/LiveViewersSheet";
import LivePollCard from "@/components/live/LivePollCard";
import LivePollComposer from "@/components/live/LivePollComposer";
import LiveQuestionsSheet from "@/components/live/LiveQuestionsSheet";
import LiveEndHostScreen, { type HostEndStats } from "@/components/live/LiveEndHostScreen";
import LiveEndViewerScreen from "@/components/live/LiveEndViewerScreen";
import {
  DEFAULT_LIVE_SETTINGS,
  buildFilterCss,
  getCommentBlockReason,
  parseLiveSettings,
  saveLiveSettings,
  type LivePoll,
  type LiveSettings,
  type LiveUserRef,
} from "@/lib/live/liveSettings";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";

import type { LiveMediaControls } from "@/components/live/LiveKitRoom";

const LiveKitRoomComponent = dynamic(
  () => import("@/components/live/LiveKitRoom"),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 flex items-center justify-center bg-black">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
      </div>
    ),
  }
);

interface HeartParticle {
  id: number;
  x: number;
  y: number;
  colorStart: string;
  colorEnd: string;
}

interface ChatMessage {
  id: string;
  name: string;
  text: string;
  avatar: string | null;
  isGift?: boolean;
  isJoin?: boolean;
  isActivity?: boolean;
  userId?: string;
  isVerified?: boolean;
}

interface GiftItem {
  id: string;
  name: string;
  icon: string;
  price: number;
}

interface GiftAnimationConfig {
  combo_window_ms: number;
  max_pending_animations: number;
  max_visible_banners: number;
  max_visible_overlays: number;
  max_visible_fullscreen: number;
}

interface GiftAnimationItem {
  id: string;
  giftId: string;
  senderId: string;
  icon: string;
  iconUrl: string;
  animationUrl: string | null;
  modelUrl: string | null;
  animationType: "none" | "banner" | "overlay" | "fullscreen";
  senderAvatarUrl: string | null;
  updatedAt: number;
  presentationType?: "banner" | "overlay" | "fullscreen";
  name: string;
  senderName: string;
  quantity: number;
  price: number;
  category: string;
  animationTier: string | null;
  animationDurationMs: number;
  soundKey: string | null;
  animationStyle: string | null;
}

export default function LiveRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const supabase = useMemo(() => createClient(), []);
  const { settings: moshiSettings } = useMoshiSettings();

  const chatChannelRef = useRef<RealtimeChannel | null>(null);
  const giftChannelRef = useRef<RealtimeChannel | null>(null);
  const pendingGiftRequestRef = useRef<{ signature: string; requestId: string } | null>(null);
  const activityLastNoticeRef = useRef(new Map<string, number>());

  const [live, setLive] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [liveErrorMessage, setLiveErrorMessage] = useState("");

  const [isHost, setIsHost] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  const [moderatorIds, setModeratorIds] = useState<string[]>([]);
  const [moderatorRoleLoading, setModeratorRoleLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const [userName, setUserName] = useState("Viewer");
  const [userAvatar, setUserAvatar] = useState<string | null>(null);

  const [chatMessage, setChatMessage] = useState("");
  const [chatReady, setChatReady] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeCommentMenuId, setActiveCommentMenuId] = useState<string | null>(null);
  const [commentActionLoading, setCommentActionLoading] = useState(false);
  const [pendingCommentDeletion, setPendingCommentDeletion] = useState<ChatMessage | null>(null);
  const [topDonors, setTopDonors] = useState<any[]>([]);

  const [hearts, setHearts] = useState<HeartParticle[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);

  const [isGiftPanelOpen, setIsGiftPanelOpen] = useState(false);
  const [isSoundboardOpen, setIsSoundboardOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isEndLiveConfirmOpen, setIsEndLiveConfirmOpen] = useState(false);
  const [isLiveProductsOpen, setIsLiveProductsOpen] = useState(false);
  const [isShopSheetOpen, setIsShopSheetOpen] = useState(false);
  const [liveSellerProducts, setLiveSellerProducts] = useState<any[]>([]);
  const [liveProductsLoading, setLiveProductsLoading] = useState(false);
  const [liveProductSaving, setLiveProductSaving] = useState(false);

  const [giftBannerQueue, setGiftBannerQueue] = useState<GiftAnimationItem[]>([]);
  const [giftPremiumQueue, setGiftPremiumQueue] = useState<GiftAnimationItem[]>([]);
  const [giftEliteQueue, setGiftEliteQueue] = useState<GiftAnimationItem[]>([]);
  const [giftAnimationConfig, setGiftAnimationConfig] = useState<GiftAnimationConfig | null>(null);
  const giftAnimationConfigRef = useRef<GiftAnimationConfig | null>(null);
  const giftQueueCountRef = useRef(0);
  const activeBannerIdsRef = useRef(new Set<string>());
  const recentBannerCombosRef = useRef(new Map<string, { id: string; quantity: number; updatedAt: number }>());
  const [mediaControls, setMediaControls] =
    useState<LiveMediaControls | null>(null);

  const [liveViewerCount, setLiveViewerCount] = useState(0);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followConfirmationVisible, setFollowConfirmationVisible] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [guestRequestLoading, setGuestRequestLoading] = useState(false);
  const [guestRequestSent, setGuestRequestSent] = useState(false);

  // Réglages, spectateurs, sondage, questions, écrans de fin
  const settingsRef = useRef<LiveSettings>(DEFAULT_LIVE_SETTINGS);
  const [liveSettings, setLiveSettings] = useState<LiveSettings>(DEFAULT_LIVE_SETTINGS);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isViewersOpen, setIsViewersOpen] = useState(false);
  const [isInteractOpen, setIsInteractOpen] = useState(false);
  const [isBeautyOpen, setIsBeautyOpen] = useState(false);
  const [composeSignal, setComposeSignal] = useState(0);
  const [liveStats, setLiveStats] = useState<HostEndStats | null>(null);
  const [isPollComposerOpen, setIsPollComposerOpen] = useState(false);
  const [isQuestionsOpen, setIsQuestionsOpen] = useState(false);
  const [presenceViewers, setPresenceViewers] = useState<LiveViewer[]>([]);
  const [pollCounts, setPollCounts] = useState<Record<string, number>>({});
  const [myPollVote, setMyPollVote] = useState<string | null>(null);
  const pollReloadTimerRef = useRef<number | null>(null);
  const lastSentAtRef = useRef(0);
  const peakViewersRef = useRef(0);
  const followersAtStartRef = useRef<number | null>(null);
  const [hostStats, setHostStats] = useState<HostEndStats | null>(null);
  const [endedForViewer, setEndedForViewer] = useState(false);
  const [accessDenied, setAccessDenied] = useState<"blocked" | "followers" | null>(null);

  const applySettings = useCallback((next: LiveSettings) => {
    settingsRef.current = next;
    setLiveSettings(next);
  }, []);

  const activePremiumGift = giftAnimationConfig?.max_visible_overlays ? giftPremiumQueue[0] ?? null : null;
  const activeEliteGift = giftAnimationConfig?.max_visible_fullscreen ? giftEliteQueue[0] ?? null : null;
  const visibleGiftBanners = giftBannerQueue.slice(0, giftAnimationConfig?.max_visible_banners ?? 0);

  const hostName =
    live?.profiles?.username ||
    live?.profiles?.full_name ||
    "Hôte";

  // Le mode est transmis par create_live_session(p_mode).
  // Le Live simple ne doit pas afficher les outils commerciaux ni Match.
  const isSellerLive =
    live?.mode === "vendeur" || live?.live_mode === "vendeur";

  const finishGiftAnimation = useCallback((type: "banner" | "overlay" | "fullscreen", giftId: string) => {
    giftQueueCountRef.current = Math.max(0, giftQueueCountRef.current - 1);
    if (type === "banner") {
      activeBannerIdsRef.current.delete(giftId);
      setGiftBannerQueue((previous) => previous.filter((item) => item.id !== giftId));
      return;
    }
    if (type === "overlay") setGiftPremiumQueue((previous) => previous.filter((item) => item.id !== giftId));
    else setGiftEliteQueue((previous) => previous.filter((item) => item.id !== giftId));
  }, []);

  // CHARGEMENT DU CLASSEMENT DES DONATEURS
  const loadTopDonors = useCallback(async () => {
    if (!id) return;

    try {
      const { data: giftsData, error: giftsError } = await supabase
        .from("live_gifts")
        .select("sender_id, total_price")
        .eq("live_id", id);

      if (giftsError) throw giftsError;

      const totals: Record<string, number> = {};

      (giftsData || []).forEach((gift) => {
        if (!gift.sender_id) return;

        totals[gift.sender_id] =
          (totals[gift.sender_id] || 0) +
          Number(gift.total_price || 0);
      });

      const topIds = Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([userId]) => userId);

      if (topIds.length === 0) {
        setTopDonors([]);
        return;
      }

      const { data: donors, error: donorsError } = await supabase
        .from("profiles")
        .select("id, username, avatar_url, full_name")
        .in("id", topIds);

      if (donorsError) throw donorsError;

      const { data: donorSettings, error: settingsError } = await supabase
        .rpc("get_live_gift_donor_visibility", { p_live_id: id });
      if (settingsError) throw settingsError;

      const donorVisibilityRows = (donorSettings || []) as Array<{
        user_id: string;
        show_activity: boolean;
      }>;
      const hiddenDonorIds = new Set(
        donorVisibilityRows
          .filter((row) => row.show_activity === false)
          .map((row) => row.user_id)
      );

      const donorMap = new Map(
        (donors || []).map((donor) => [
          donor.id,
          hiddenDonorIds.has(donor.id)
            ? { ...donor, username: "Anonyme", full_name: "Anonyme", avatar_url: null }
            : donor,
        ])
      );

      const orderedDonors = topIds
        .map((userId) => donorMap.get(userId))
        .filter(Boolean);

      setTopDonors(orderedDonors);
    } catch (error) {
      console.error("Erreur classement donateurs :", error);
    }
  }, [id, supabase]);

  const addLiveHeart = useCallback((x: number, y: number, colorStart = "#FF8FB1", colorEnd = "#9D7BEA") => {
    if (moshiSettings.reducedMotion) return;
    const heart: HeartParticle = {
      id: Date.now() + Math.random(),
      x: Math.max(12, Math.min(window.innerWidth - 12, x)),
      y: Math.max(24, Math.min(window.innerHeight - 24, y)),
      colorStart,
      colorEnd,
    };
    setHearts((previous) => [...previous.slice(-35), heart]);
    window.setTimeout(() => {
      setHearts((previous) => previous.filter((item) => item.id !== heart.id));
    }, 2200);
  }, [moshiSettings.reducedMotion]);

  const addLiveActivityNotice = useCallback((kind: "like" | "share", name: string, userId?: string, isVerified = false) => {
    const key = `${kind}:${userId || name}`;
    const now = Date.now();
    const previousNotice = activityLastNoticeRef.current.get(key) || 0;
    // Regroupe les tapotements rapides d'une même personne pour ne pas saturer le chat.
    if (now - previousNotice < 2500) return;
    activityLastNoticeRef.current.set(key, now);
    const safeName = name || "Un spectateur";
    const activity: ChatMessage = {
      id: `activity-${kind}-${userId || safeName}-${now}`,
      name: safeName,
      text: kind === "like" ? "a envoyé des J’aime ❤️" : "a partagé le live ↗",
      avatar: null,
      userId,
      isVerified,
      isActivity: true,
    };
    setMessages((previous) => [...previous.slice(-99), activity]);
  }, []);

  const broadcastLiveActivity = (kind: "like" | "share", x?: number, y?: number) => {
    const payload = {
      kind,
      name: userName,
      userId: currentUser?.id || null,
      isVerified: isAdmin,
      x: typeof x === "number" ? x / Math.max(1, window.innerWidth) : undefined,
      y: typeof y === "number" ? y / Math.max(1, window.innerHeight) : undefined,
    };
    addLiveActivityNotice(kind, userName, currentUser?.id, isAdmin);
    const channel = chatChannelRef.current;
    if (channel) {
      void channel.send({ type: "broadcast", event: "live_activity", payload })
        .then((result) => {
          if (result !== "ok") console.warn("Activité live non diffusée :", result);
        })
        .catch((error) => console.error("Diffusion activité live :", error));
    }
  };

  // Un tap crée le cœur immédiatement, incrémente le compteur et diffuse la réaction aux autres spectateurs.
  const registerLiveLike = (x: number, y: number) => {
    addLiveHeart(x, y);
    broadcastLiveActivity("like", x, y);
    if (!currentUser || !id) return;
    void supabase.rpc("increment_live_like", { p_live_id: id }).then(({ data, error }) => {
      if (error) {
        console.error("Erreur enregistrement J'aime :", error);
        return;
      }
      setLikeCount(Number(data || 0));
    });
  };

  // GESTION DES J'AIME : tap sur la vidéo ou sur le bouton cœur.
  const handleScreenTap = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (
      target.closest("button") ||
      target.closest("input") ||
      target.closest("a") ||
      target.closest("[data-no-heart]")
    ) return;
    registerLiveLike(e.clientX, e.clientY);
  };

  const handleQuickLike = () => {
    if (!currentUser) {
      router.push("/auth/login");
      return;
    }
    registerLiveLike(window.innerWidth - 44, window.innerHeight - 150);
  };

  // CHARGEMENT DU LIVE ET DU PROFIL
  useEffect(() => {
    if (!id) {
      setLiveErrorMessage("Identifiant du live manquant.");
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadLive() {
      setLoading(true);
      setLiveErrorMessage("");

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (cancelled) return;

        setCurrentUser(user);

        const { data: liveData, error: liveError } = await supabase
          .from("lives")
          .select("*, product:products(*)")
          .eq("id", id)
          .maybeSingle();

        if (liveError) throw liveError;
        if (!liveData) throw new Error("Aucun live trouvé.");

        if (liveData.status === "ended") {
          router.replace("/");
          return;
        }

        const { data: hostProfile } = await supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url, country, is_verified, role")
          .eq("id", liveData.host_id)
          .maybeSingle();

        if (cancelled) return;

        setLive({ ...liveData, profiles: hostProfile });
        setIsHost(user?.id === liveData.host_id);
        setLikeCount(Number(liveData.like_count || 0));

        const loadedSettings = parseLiveSettings(liveData.settings);
        applySettings(loadedSettings);
        const hostViewing = user?.id === liveData.host_id;
        let followsHost = false;

        if (user) {
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("role, is_verified, username, full_name, avatar_url")
            .eq("id", user.id)
            .maybeSingle();

          if (cancelled) return;

          // Le badge LIVE est attribué au compte certifié ou au compte administrateur.
          // On utilise les deux champs de profil pour éviter un état faux si l'un est retardé.
          setIsAdmin(!!(userProfile?.is_verified || userProfile?.role === "admin"));
          setUserName(
            userProfile?.username ||
              userProfile?.full_name ||
              "Viewer"
          );

          setUserAvatar(userProfile?.avatar_url || null);

          const { data: wallet } = await supabase
            .from("wallets")
            .select("coins_balance")
            .eq("user_id", user.id)
            .maybeSingle();

          setWalletBalance(Number(wallet?.coins_balance || 0));

          if (user.id !== liveData.host_id) {
            const { data: follow } = await supabase
              .from("follows")
              .select("follower_id, following_id")
              .eq("follower_id", user.id)
              .eq("following_id", liveData.host_id)
              .maybeSingle();

            followsHost = !!follow;

            if (!cancelled) {
              setIsFollowing(!!follow);
            }
          }
        }

        if (!hostViewing && loadedSettings.audience === "followers" && !followsHost) {
          setAccessDenied("followers");
        }

        if (hostViewing) {
          const { count } = await supabase
            .from("follows")
            .select("follower_id", { count: "exact", head: true })
            .eq("following_id", liveData.host_id);
          followersAtStartRef.current = count ?? 0;
        }

        await loadTopDonors();
      } catch (error) {
        console.error("Erreur chargement live :", error);

        if (!cancelled) {
          setLiveErrorMessage(
            error instanceof Error
              ? error.message
              : "Erreur inconnue."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadLive();

    return () => {
      cancelled = true;
    };
  }, [id, router, supabase, loadTopDonors, applySettings]);

  // VÉRIFICATION DU RÔLE DE MODÉRATEUR
  useEffect(() => {
    if (!id || !currentUser?.id || isHost) {
      setIsModerator(false);
      setModeratorRoleLoading(false);
      return;
    }

    let cancelled = false;

    async function checkModeratorRole() {
      setModeratorRoleLoading(true);

      try {
        const response = await fetch(
          `/api/live/moderators?liveId=${encodeURIComponent(id)}`,
          { cache: "no-store" }
        );

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            result.error || "Impossible de vérifier le rôle."
          );
        }

        if (!cancelled) {
          setIsModerator(result.isModerator === true);
          setModeratorIds(
            Array.isArray(result.moderatorIds)
              ? result.moderatorIds.filter((value: unknown): value is string => typeof value === "string")
              : []
          );
        }
      } catch (error) {
        console.error("Vérification du rôle modérateur :", error);

        if (!cancelled) {
          setIsModerator(false);
        }
      } finally {
        if (!cancelled) {
          setModeratorRoleLoading(false);
        }
      }
    }

    void checkModeratorRole();

    return () => {
      cancelled = true;
    };
  }, [id, currentUser?.id, isHost]);

  // Actualiser les badges et permissions dès qu'un rôle change en base.
  useEffect(() => {
    if (!id || !currentUser?.id) return;
    let cancelled = false;
    const refreshRoles = async () => {
      try {
        const response = await fetch(`/api/live/moderators?liveId=${encodeURIComponent(id)}`, { cache: "no-store" });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || cancelled) return;
        setIsModerator(result.isModerator === true);
        setModeratorIds(Array.isArray(result.moderatorIds) ? result.moderatorIds.filter((value: unknown): value is string => typeof value === "string") : []);
      } catch (error) {
        console.error("Synchronisation rôle modérateur :", error);
      }
    };
    const channel = supabase
      .channel(`live-moderators-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "live_moderators", filter: `live_id=eq.${id}` }, () => { void refreshRoles(); })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [id, currentUser?.id, supabase]);

  // SYNCHRONISATION DU LIVE EN TEMPS RÉEL : J'aime, réglages, fin du direct
  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`live-like-count-${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lives",
          filter: `id=eq.${id}`,
        },
        (payload) => {
          const updatedLive = payload.new as {
            like_count?: number;
            status?: string;
            settings?: unknown;
          };

          setLikeCount(Number(updatedLive.like_count || 0));

          // L'hôte est le seul à écrire les réglages : il garde sa copie locale.
          if (!isHost && updatedLive.settings !== undefined) {
            applySettings(parseLiveSettings(updatedLive.settings));
          }

          if (!isHost && updatedLive.status === "ended") {
            setEndedForViewer(true);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, isHost, applySettings]);

  // ACTUALISATION DU TOP DONATEURS EN TEMPS RÉEL
  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`live-top-donors-${id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "live_gifts",
          filter: `live_id=eq.${id}`,
        },
        () => {
          void loadTopDonors();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, loadTopDonors]);

  // CHAT EN TEMPS RÉEL
  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`live-chat-${id}`, {
        config: { broadcast: { self: false } },
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_messages", filter: `live_id=eq.${id}` }, async ({ new: row }) => {
        const record = row as { id: string; user_id: string; content: string; created_at: string };
        if (!record?.id || !record.user_id) return;
        const { data: profile } = await supabase.from("profiles").select("username,full_name,avatar_url,is_verified,role").eq("id", record.user_id).maybeSingle();
        const incoming: ChatMessage = {
          id: record.id,
          userId: record.user_id,
          name: profile?.username || profile?.full_name || "Viewer",
          text: record.content,
          avatar: profile?.avatar_url || null,
          isVerified: !!(profile?.is_verified || profile?.role === "admin"),
        };
        setMessages((previous) => previous.some((item) => item.id === incoming.id) ? previous : [...previous, incoming]);
      })
      .on("broadcast", { event: "live_activity" }, ({ payload }) => {
        const activity = payload as { kind?: string; name?: string; userId?: string | null; isVerified?: boolean; x?: number; y?: number } | null;
        if (!activity || (activity.kind !== "like" && activity.kind !== "share")) return;
        if (activity.kind === "like" && typeof activity.x === "number" && typeof activity.y === "number") {
          addLiveHeart(activity.x * window.innerWidth, activity.y * window.innerHeight);
        }
        addLiveActivityNotice(activity.kind, activity.name || "Un spectateur", activity.userId || undefined, activity.isVerified === true);
      })
      .on("broadcast", { event: "delete_message" }, ({ payload }) => {
        const messageId = (payload as { messageId?: string } | null)?.messageId;
        if (!messageId) return;
        setMessages((previous) => previous.filter((item) => item.id !== messageId));
        setActiveCommentMenuId((current) => current === messageId ? null : current);
      })
      .on("broadcast", { event: "join" }, ({ payload }) => {
        setMessages((previous) => [
          ...previous,
          {
            id: `${Date.now()}-${Math.random()}`,
            name: payload?.name || "Viewer",
            text: "a rejoint le live",
            avatar: payload?.avatar || null,
            isVerified: payload?.isVerified === true,
            isJoin: true,
          },
        ]);
      })
      .subscribe((status) => {
        setChatReady(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") {
          void channel.send({
            type: "broadcast",
            event: "join",
            payload: {
              name: userName,
              avatar: userAvatar,
              isVerified: isAdmin,
            },
          });
        }
      });

    chatChannelRef.current = channel;

    let historyCancelled = false;
    void (async () => {
      const { data: rows, error } = await supabase
        .from("live_messages")
        .select("id,user_id,content,created_at")
        .eq("live_id", id)
        .order("created_at", { ascending: true })
        .limit(60);
      if (historyCancelled || error || !rows?.length) return;
      const userIds = Array.from(new Set(rows.map((row) => row.user_id)));
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url,is_verified,role")
        .in("id", userIds);
      if (historyCancelled) return;
      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      const history: ChatMessage[] = rows.map((row) => {
        const profile = profileMap.get(row.user_id);
        return {
          id: row.id,
          userId: row.user_id,
          name: profile?.username || profile?.full_name || "Viewer",
          text: row.content,
          avatar: profile?.avatar_url || null,
          isVerified: !!(profile?.is_verified || profile?.role === "admin"),
        };
      });
      setMessages((previous) => {
        const known = new Set(previous.map((item) => item.id));
        return [...history.filter((item) => !known.has(item.id)), ...previous].slice(-100);
      });
    })();

    return () => {
      historyCancelled = true;
      setChatReady(false);
      chatChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, userName, userAvatar, isAdmin, addLiveHeart, addLiveActivityNotice]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    giftAnimationConfigRef.current = null;
    setGiftAnimationConfig(null);
    void supabase.from("gift_animation_config")
      .select("combo_window_ms,max_pending_animations,max_visible_banners,max_visible_overlays,max_visible_fullscreen")
      .eq("id", true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          console.error("Configuration des animations cadeaux indisponible :", error);
          return;
        }
        const config = data as GiftAnimationConfig;
        giftAnimationConfigRef.current = config;
        setGiftAnimationConfig(config);
      });
    return () => { cancelled = true; };
  }, [id, supabase]);
  // CADEAUX EN TEMPS RÉEL : seuls les INSERT reçus après l'abonnement déclenchent une animation.
  // Aucun chargement de l'historique live_gifts n'est effectué : pas de rejeu à l'arrivée.
  useEffect(() => {
    if (!id) return;
    giftQueueCountRef.current = 0;
    activeBannerIdsRef.current.clear();
    recentBannerCombosRef.current.clear();
    setGiftBannerQueue([]);
    setGiftPremiumQueue([]);
    setGiftEliteQueue([]);
    const seenGiftIds = new Set<string>();
    const channel = supabase
      .channel(`live-gifts-db-${id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "live_gifts",
        filter: `live_id=eq.${id}`,
      }, async ({ new: row }) => {
        const giftRow = row as { id: string; gift_id: string; sender_id: string; quantity: number };
        if (!giftRow?.id || seenGiftIds.has(giftRow.id)) return;
        seenGiftIds.add(giftRow.id);
        const [{ data: gift }, { data: sender }] = await Promise.all([
          supabase.from("gifts").select("name,icon,icon_url,animation_url,model_url,price,category,coin_tier,animation_tier,animation_duration_ms,sound_key,animation_style").eq("id", giftRow.gift_id).maybeSingle(),
          supabase.from("profiles").select("username,full_name,avatar_url,is_verified,role").eq("id", giftRow.sender_id).maybeSingle(),
        ]);
        if (!gift?.name) return;

        const tierId = gift.coin_tier === "populaire" ? "popular" : gift.coin_tier;
        const { data: tier } = await supabase
          .from("gift_tiers")
          .select("type_animation")
          .eq("id", tierId)
          .maybeSingle();
        const presentation = tier?.type_animation;
        const validPresentation = presentation === "banner" || presentation === "overlay" || presentation === "fullscreen";
        const senderName = sender?.username || sender?.full_name || "Un spectateur";
        const animation: GiftAnimationItem = {
          id: giftRow.id,
          giftId: giftRow.gift_id,
          senderId: giftRow.sender_id,
          icon: gift.icon || "",
          iconUrl: gift.icon_url || `/api/gifts/icons/${giftRow.gift_id}`,
          animationUrl: gift.animation_url || null,
          modelUrl: gift.model_url || null,
          animationType: validPresentation ? presentation : "none",
          senderAvatarUrl: sender?.avatar_url || null,
          updatedAt: Date.now(),
          name: gift.name,
          senderName,
          quantity: Number(giftRow.quantity || 1),
          price: Number(gift.price || 0),
          category: gift.category || "fantaisie",
          animationTier: gift.animation_tier || null,
          animationDurationMs: Number(gift.animation_duration_ms || 0),
          soundKey: gift.sound_key || null,
          animationStyle: gift.animation_style || null,
        };

        let animationConfig = giftAnimationConfigRef.current;
        if (validPresentation && !animationConfig) {
          const { data: configData } = await supabase.from("gift_animation_config")
            .select("combo_window_ms,max_pending_animations,max_visible_banners,max_visible_overlays,max_visible_fullscreen")
            .eq("id", true)
            .maybeSingle();
          if (configData) {
            animationConfig = configData as GiftAnimationConfig;
            giftAnimationConfigRef.current = animationConfig;
            setGiftAnimationConfig(animationConfig);
          }
        }
        if (validPresentation && animationConfig) {
          const now = Date.now();
          const pendingCount = giftQueueCountRef.current;

          if (presentation === "banner") {
            const comboKey = `${giftRow.sender_id}:${giftRow.gift_id}`;
            const recent = recentBannerCombosRef.current.get(comboKey);
            const withinComboWindow = !!recent && now - recent.updatedAt < animationConfig.combo_window_ms;
            const comboQuantity = withinComboWindow ? recent.quantity + animation.quantity : animation.quantity;
            const comboId = withinComboWindow && activeBannerIdsRef.current.has(recent.id) ? recent.id : animation.id;

            if (withinComboWindow && activeBannerIdsRef.current.has(recent.id)) {
              setGiftBannerQueue((previous) => previous.map((item) =>
                item.id === recent.id ? { ...item, quantity: comboQuantity, updatedAt: now } : item
              ));
              recentBannerCombosRef.current.set(comboKey, { id: recent.id, quantity: comboQuantity, updatedAt: now });
            } else if (pendingCount < animationConfig.max_pending_animations) {
              const bannerItem: GiftAnimationItem = { ...animation, id: comboId, quantity: comboQuantity, updatedAt: now, presentationType: "banner" };
              activeBannerIdsRef.current.add(comboId);
              giftQueueCountRef.current += 1;
              setGiftBannerQueue((previous) => [...previous, bannerItem]);
              recentBannerCombosRef.current.set(comboKey, { id: comboId, quantity: comboQuantity, updatedAt: now });
            }
            // Au-delà de 10 éléments en attente, les petits cadeaux restent comptés sans animation.
          } else if (presentation === "overlay") {
            giftQueueCountRef.current += 1;
            setGiftPremiumQueue((previous) => [...previous, { ...animation, presentationType: "overlay" }]);
          } else {
            giftQueueCountRef.current += 1;
            setGiftEliteQueue((previous) => [...previous, { ...animation, presentationType: "fullscreen" }]);
          }
        }

        const giftMessage: ChatMessage = {
          id: `gift-${giftRow.id}`,
          name: senderName,
          text: `a envoyé ${animation.quantity > 1 ? `${animation.quantity} × ` : ""}${animation.name} !`,
          avatar: sender?.avatar_url || null,
          isGift: true,
          userId: giftRow.sender_id,
          isVerified: !!(sender?.is_verified || sender?.role === "admin"),
        };
        setMessages((previous) => previous.some((item) => item.id === giftMessage.id) ? previous : [...previous, giftMessage]);
        void loadTopDonors();
      })
      .subscribe();
    giftChannelRef.current = channel;
    return () => {
      giftChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, loadTopDonors]);

  // ENVOYER UN MESSAGE
  const handleSendMessage = async () => {
    const content = chatMessage.trim().slice(0, 500);
    if (!content || !currentUser?.id || !id) return;
    if (!chatReady || !chatChannelRef.current) {
      alert("Connexion au chat en cours. Réessaie dans un instant.");
      return;
    }
    const blockReason = getCommentBlockReason({
      settings: settingsRef.current,
      userId: currentUser.id,
      isFollowing,
      isPrivileged: isHost || isModerator,
      lastSentAt: lastSentAtRef.current,
      content,
    });
    if (blockReason) {
      alert(blockReason);
      return;
    }
    const { error } = await supabase.from("live_messages").insert({
      live_id: id,
      user_id: currentUser.id,
      content,
    });
    if (error) {
      console.error("Enregistrement commentaire live :", error);
      alert(error.message || "Le commentaire n'a pas pu être envoyé.");
      return;
    }
    lastSentAtRef.current = Date.now();
    setChatMessage("");
  };

  // ACTIONS SUR UN COMMENTAIRE
  const handleReplyToComment = (message: ChatMessage) => {
    const prefix = "@" + message.name + " ";
    setChatMessage((current) => current.startsWith(prefix) ? current : prefix + current);
    setActiveCommentMenuId(null);
  };

  const handleFollowCommentAuthor = async (message: ChatMessage) => {
    if (!currentUser) { router.push("/auth/login"); return; }
    if (!message.userId || message.userId === currentUser.id) { setActiveCommentMenuId(null); return; }
    setCommentActionLoading(true);
    try {
      const { data: existing, error: lookupError } = await supabase.from("follows").select("follower_id, following_id").eq("follower_id", currentUser.id).eq("following_id", message.userId).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        const { error } = await supabase.from("follows").delete().eq("follower_id", currentUser.id).eq("following_id", message.userId);
        if (error) throw error;
        alert("Tu ne suis plus " + message.name + ".");
      } else {
        const { error } = await supabase.from("follows").insert({ follower_id: currentUser.id, following_id: message.userId });
        if (error && error.code !== "23505") throw error;
        alert("Tu suis maintenant " + message.name + ".");
      }
    } catch (error) { console.error(error); alert("Impossible de modifier cet abonnement."); }
    finally { setCommentActionLoading(false); setActiveCommentMenuId(null); }
  };

  const handleReportComment = async (message: ChatMessage) => {
    if (!currentUser) { router.push("/auth/login"); return; }
    const reason = window.prompt("Pourquoi souhaites-tu signaler ce commentaire ?");
    if (!reason || !reason.trim()) return;
    setCommentActionLoading(true);
    try {
      const { error } = await supabase.from("support_tickets").insert({
        user_id: currentUser.id,
        subject: "Signalement d’un commentaire pendant un live",
        message: "Live : " + id + "\nAuteur : " + message.name + "\nIdentifiant : " + (message.userId || "indisponible") + "\nCommentaire : " + message.text + "\nMotif : " + reason.trim(),
      });
      if (error) throw error;
      alert("Merci. Ton signalement a été transmis à l’équipe Moshi.");
      setActiveCommentMenuId(null);
    } catch (error) { console.error(error); alert("Le signalement n’a pas pu être envoyé."); }
    finally { setCommentActionLoading(false); }
  };

  const handleDeleteLiveComment = (message: ChatMessage) => {
    if (!currentUser || (!isModerator && !isHost) || !message.id) return;
    if (message.userId === live?.host_id || (message.userId && moderatorIds.includes(message.userId))) {
      alert("Un modérateur ne peut pas supprimer le commentaire de l’hôte ou d’un autre modérateur.");
      setActiveCommentMenuId(null);
      return;
    }
    setPendingCommentDeletion(message);
    setActiveCommentMenuId(null);
  };

  const confirmDeleteLiveComment = async () => {
    const message = pendingCommentDeletion;
    if (!message || commentActionLoading || (!isModerator && !isHost)) return;
    setCommentActionLoading(true);
    try {
      const response = await fetch("/api/live/comments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ liveId: id, messageId: message.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Suppression impossible.");
      setMessages((previous) => previous.filter((item) => item.id !== message.id));
      setPendingCommentDeletion(null);
    } catch (error) {
      console.error("Suppression commentaire live :", error);
      alert(error instanceof Error ? error.message : "Impossible de supprimer ce commentaire.");
    } finally {
      setCommentActionLoading(false);
    }
  };

  const handleTranslateComment = (message: ChatMessage) => {
    window.open("https://translate.google.com/?sl=auto&tl=fr&text=" + encodeURIComponent(message.text) + "&op=translate", "_blank", "noopener,noreferrer");
    setActiveCommentMenuId(null);
  };

  // SUIVRE / NE PLUS SUIVRE
  const handleFollow = async () => {
    if (!currentUser) {
      router.push("/auth/login");
      return;
    }

    if (!live?.host_id || currentUser.id === live.host_id) return;

    setFollowLoading(true);

    try {
      if (isFollowing) {
        const { error } = await supabase
          .from("follows")
          .delete()
          .eq("follower_id", currentUser.id)
          .eq("following_id", live.host_id);

        if (error) throw error;

        setIsFollowing(false);
      } else {
        const { error } = await supabase.from("follows").insert({
          follower_id: currentUser.id,
          following_id: live.host_id,
        });

        if (error) throw error;

        setIsFollowing(true);
        setFollowConfirmationVisible(true);
        window.setTimeout(() => setFollowConfirmationVisible(false), 2000);
      }
    } catch (error: any) {
      console.error("Erreur suivi :", error);
      alert(error?.message || "Impossible de modifier le suivi.");
    } finally {
      setFollowLoading(false);
    }
  };

  // PARTAGER LE LIVE : prévenir les autres spectateurs seulement après un partage confirmé.
  const handleShare = async () => {
    const url = window.location.href;
    const announceShare = () => broadcastLiveActivity("share");

    try {
      if (navigator.share) {
        await navigator.share({
          title: `Live de ${hostName}`,
          text: "Rejoins-moi sur ce live Moshi !",
          url,
        });
        announceShare();
      } else {
        await navigator.clipboard.writeText(url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
        announceShare();
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        try {
          await navigator.clipboard.writeText(url);
          setShareCopied(true);
          window.setTimeout(() => setShareCopied(false), 2000);
          announceShare();
        } catch {
          alert(`Copie ce lien : ${url}`);
        }
      }
    }
  };

  // DEMANDER À REJOINDRE LE LIVE COMME INVITÉ
  const handleRequestToJoin = async () => {
    if (!currentUser) {
      router.push("/auth/login");
      return;
    }

    if (!live?.id || isHost || guestRequestLoading || guestRequestSent) {
      return;
    }

    setGuestRequestLoading(true);

    try {
      const response = await fetch("/api/live/guest-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ liveId: live.id }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error || "Impossible d'envoyer la demande."
        );
      }

      setGuestRequestSent(true);
    } catch (error) {
      console.error("Erreur demande invité :", error);
      alert(
        error instanceof Error
          ? error.message
          : "Impossible d'envoyer la demande."
      );
    } finally {
      setGuestRequestLoading(false);
    }
  };

  // ENVOYER UN CADEAU
  const handleSendGift = async (
    gift: GiftItem,
    quantity = 1,
    recipientId?: string
  ) => {
    if (!currentUser || !live) {
      alert("Connecte-toi pour envoyer un cadeau.");
      return;
    }

    const safeQuantity = Math.max(
      1,
      Math.min(999, Math.floor(Number(quantity) || 1))
    );

    const unitPrice = Number(gift.price);

    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      alert("Prix du cadeau invalide.");
      return;
    }

    const totalPrice = unitPrice * safeQuantity;

    if (walletBalance < totalPrice) {
      alert("Solde insuffisant ! Recharge ton portefeuille.");
      return;
    }

    const requestSignature = JSON.stringify([live.id, gift.id, safeQuantity, recipientId ?? null]);
    if (pendingGiftRequestRef.current?.signature !== requestSignature) {
      pendingGiftRequestRef.current = { signature: requestSignature, requestId: crypto.randomUUID() };
    }
    const requestId = pendingGiftRequestRef.current.requestId;

    try {
      const { data: giftResult, error: giftError } =
        await supabase.rpc("send_live_gift", {
          p_live_id: live.id,
          p_gift_id: gift.id,
          p_quantity: safeQuantity,
          p_recipient_id: recipientId ?? null,
          p_request_id: requestId,
        });

      if (giftError) throw giftError;

      const newBalance = Number(
        giftResult?.coins_balance ??
          walletBalance - totalPrice
      );

      setWalletBalance(newBalance);
      pendingGiftRequestRef.current = null;

      // L'animation et le message cadeau sont déclenchés par l'INSERT
      // confirmé dans live_gifts, pas par une animation optimiste.
      void giftResult;

      await loadTopDonors();
    } catch (error: any) {
      console.error("Erreur cadeau :", error);
      alert(error?.message || "Impossible d'envoyer le cadeau.");
      throw error;
    }
  };

  // Produits vendeur : gestion de l'épinglage pendant le direct.
  const openLiveProducts = async () => {
    if (!isHost || !currentUser?.id) return;
    setIsMoreOpen(false);
    setIsLiveProductsOpen(true);
    setLiveProductsLoading(true);
    try {
      if (isAdmin) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("Session expirée. Reconnecte-toi.");
        const response = await fetch("/api/products?include_products=1", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error || "Impossible de charger les produits des boutiques.");
        setLiveSellerProducts(result?.products || []);
      } else {
        const { data, error } = await supabase
          .from("products")
          .select("id,title,price,currency,stock,images")
          .eq("seller_id", currentUser.id)
          .eq("status", "active")
          .gt("stock", 0)
          .order("created_at", { ascending: false });
        if (error) throw error;
        setLiveSellerProducts(data || []);
      }
    } catch (error) {
      console.error("Chargement des produits du live :", error);
      alert("Impossible de charger les produits disponibles.");
    } finally {
      setLiveProductsLoading(false);
    }
  };

  const handlePinLiveProduct = async (product: any | null) => {
    if (!isHost || !currentUser?.id || !live?.id || liveProductSaving) return;
    setLiveProductSaving(true);
    try {
      const { error } = await supabase
        .from("lives")
        .update({ product_id: product?.id ?? null })
        .eq("id", live.id)
        .eq("host_id", currentUser.id);
      if (error) throw error;
      const image = Array.isArray(product?.images)
        ? product.images.find((item: any) => typeof item === "string" ? item.trim() : typeof item?.url === "string" && item.url.trim())
        : null;
      const imageUrl = typeof image === "string" ? image : image?.url || null;
      setLive((previous: any) => ({
        ...previous,
        product: product ? { ...product, image_url: imageUrl, price: Number(product.price || 0) } : null,
      }));
      setIsLiveProductsOpen(false);
    } catch (error: any) {
      console.error("Modification du produit épinglé :", error);
      alert(error?.message || "Impossible de modifier le produit du live.");
    } finally {
      setLiveProductSaving(false);
    }
  };

  // BLOQUÉ PENDANT LE LIVE : le spectateur est sorti immédiatement
  useEffect(() => {
    if (!currentUser?.id || isHost) return;
    if (liveSettings.blocked.some((user) => user.id === currentUser.id)) {
      setAccessDenied("blocked");
    }
  }, [liveSettings.blocked, currentUser?.id, isHost]);

  // LISTE DES SPECTATEURS (présence en temps réel)
  useEffect(() => {
    if (!id || !live?.id || accessDenied || endedForViewer || hostStats) return;
    const hostId = live.host_id as string;
    const key = currentUser?.id ?? `guest-${Math.random().toString(36).slice(2)}`;
    const channel = supabase.channel(`live-presence-${id}`, { config: { presence: { key } } });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState() as Record<
          string,
          Array<{ userId?: string | null; name?: string; avatar?: string | null; isVerified?: boolean }>
        >;
        const list: LiveViewer[] = Object.entries(state)
          .map(([presenceKey, metas]) => ({
            id: presenceKey,
            userId: metas[0]?.userId ?? null,
            name: metas[0]?.name || "Spectateur",
            avatar: metas[0]?.avatar ?? null,
            isVerified: metas[0]?.isVerified === true,
          }))
          .filter((viewer) => viewer.userId !== hostId);
        setPresenceViewers(list);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({ userId: currentUser?.id ?? null, name: userName, avatar: userAvatar, isVerified: isAdmin });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, live?.id, live?.host_id, currentUser?.id, userName, userAvatar, isAdmin, supabase, accessDenied, endedForViewer, hostStats]);

  // PIC DE SPECTATEURS (pour le bilan de l'hôte)
  useEffect(() => {
    peakViewersRef.current = Math.max(peakViewersRef.current, liveViewerCount, presenceViewers.length);
  }, [liveViewerCount, presenceViewers.length]);

  // RÉGLAGES DU LIVE : enregistrés dans lives.settings et diffusés en temps réel
  const updateLiveSettings = useCallback(
    async (next: LiveSettings): Promise<boolean> => {
      if (!live?.id || !isHost) return false;
      const previous = settingsRef.current;
      applySettings(next);
      setSettingsSaving(true);
      const message = await saveLiveSettings(supabase, live.id, next);
      setSettingsSaving(false);
      if (message) {
        applySettings(previous);
        alert(message);
        return false;
      }
      return true;
    },
    [live?.id, isHost, supabase, applySettings]
  );

  const authorRef = (message: ChatMessage): LiveUserRef | null =>
    message.userId &&
    message.userId !== live?.host_id &&
    message.userId !== currentUser?.id &&
    !moderatorIds.includes(message.userId)
      ? { id: message.userId, name: message.name }
      : null;

  const toggleMuteUser = async (target: LiveUserRef | null) => {
    if (!target || !isHost) return;
    const current = settingsRef.current;
    const muted = current.muted.some((user) => user.id === target.id)
      ? current.muted.filter((user) => user.id !== target.id)
      : [...current.muted, target].slice(-200);
    await updateLiveSettings({ ...current, muted });
  };

  const blockUser = async (target: LiveUserRef | null) => {
    if (!target || !isHost) return;
    if (!window.confirm(`Bloquer ${target.name} ? Il sera retiré du live et ne pourra pas revenir.`)) return;
    const current = settingsRef.current;
    if (current.blocked.some((user) => user.id === target.id)) return;
    const saved = await updateLiveSettings({
      ...current,
      blocked: [...current.blocked, target].slice(-500),
      muted: current.muted.filter((user) => user.id !== target.id),
    });
    // Côté serveur : exclusion de LiveKit + refus d'un nouveau jeton.
    if (saved) await callBlockApi(target.id, "block");
  };

  const callBlockApi = async (userId: string, action: "block" | "unblock") => {
    try {
      const response = await fetch("/api/live/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ live_id: id, user_id: userId, action }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        alert(result.error || "Le blocage n'a pas pu être appliqué côté serveur.");
      }
    } catch (error) {
      console.error("Blocage serveur :", error);
    }
  };

  // Réglages modifiés depuis la feuille : un spectateur débloqué retrouve l'accès côté serveur.
  const handleSettingsChange = async (next: LiveSettings) => {
    const removed = settingsRef.current.blocked.filter((user) => !next.blocked.some((u) => u.id === user.id));
    const saved = await updateLiveSettings(next);
    if (saved) for (const user of removed) await callBlockApi(user.id, "unblock");
  };

  const pinComment = async (message: { id: string; userId?: string | null; name: string; text: string; avatar: string | null }) => {
    if (!isHost) return;
    await updateLiveSettings({
      ...settingsRef.current,
      pinned: { id: message.id, userId: message.userId ?? null, name: message.name, text: message.text, avatar: message.avatar },
    });
    setActiveCommentMenuId(null);
  };

  const unpinComment = () => {
    void updateLiveSettings({ ...settingsRef.current, pinned: null });
  };

  // SONDAGES
  const activePoll = liveSettings.poll;

  const loadPollVotes = useCallback(
    async (pollId: string) => {
      if (!id) return;
      const { data, error } = await supabase
        .from("live_poll_votes")
        .select("option_id,user_id")
        .eq("live_id", id)
        .eq("poll_id", pollId)
        .limit(5000);
      if (error || !data) {
        if (error) console.error("Chargement des votes :", error);
        return;
      }
      const counts: Record<string, number> = {};
      let mine: string | null = null;
      data.forEach((row) => {
        counts[row.option_id] = (counts[row.option_id] || 0) + 1;
        if (row.user_id === currentUser?.id) mine = row.option_id;
      });
      setPollCounts(counts);
      setMyPollVote(mine);
    },
    [id, supabase, currentUser?.id]
  );

  useEffect(() => {
    if (!id || !activePoll?.id) {
      setPollCounts({});
      setMyPollVote(null);
      return;
    }
    const pollId = activePoll.id;
    void loadPollVotes(pollId);
    const channel = supabase
      .channel(`live-poll-${id}-${pollId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_poll_votes", filter: `live_id=eq.${id}` },
        () => {
          if (pollReloadTimerRef.current !== null) window.clearTimeout(pollReloadTimerRef.current);
          pollReloadTimerRef.current = window.setTimeout(() => void loadPollVotes(pollId), 400);
        }
      )
      .subscribe();
    return () => {
      if (pollReloadTimerRef.current !== null) window.clearTimeout(pollReloadTimerRef.current);
      void supabase.removeChannel(channel);
    };
  }, [id, activePoll?.id, supabase, loadPollVotes]);

  const launchPoll = async (poll: LivePoll) => {
    if (await updateLiveSettings({ ...settingsRef.current, poll })) setIsPollComposerOpen(false);
  };

  const closePoll = () => {
    const current = settingsRef.current;
    if (current.poll) void updateLiveSettings({ ...current, poll: { ...current.poll, status: "closed" } });
  };

  const removePoll = () => {
    void updateLiveSettings({ ...settingsRef.current, poll: null });
  };

  const handleVotePoll = async (optionId: string) => {
    const poll = settingsRef.current.poll;
    if (!poll || poll.status !== "open" || myPollVote) return;
    if (!currentUser?.id) {
      router.push("/auth/login");
      return;
    }
    setMyPollVote(optionId);
    setPollCounts((previous) => ({ ...previous, [optionId]: (previous[optionId] || 0) + 1 }));
    const { error } = await supabase.from("live_poll_votes").insert({
      live_id: id,
      poll_id: poll.id,
      user_id: currentUser.id,
      option_id: optionId,
    });
    if (error && error.code !== "23505") {
      console.error("Vote du sondage :", error);
      alert("Ton vote n’a pas pu être enregistré.");
    }
    void loadPollVotes(poll.id);
  };

  // BILAN DE FIN DE LIVE (hôte)
  const buildHostStats = async (): Promise<HostEndStats> => {
    const startedRaw = live?.started_at || live?.created_at;
    const startedMs = startedRaw ? new Date(startedRaw).getTime() : NaN;
    const durationSeconds = Number.isFinite(startedMs) ? Math.max(0, Math.round((Date.now() - startedMs) / 1000)) : 0;

    let giftCoins = 0;
    let giftCount = 0;
    const { data: giftRows } = await supabase.from("live_gifts").select("total_price,quantity").eq("live_id", live.id);
    (giftRows || []).forEach((row) => {
      giftCoins += Number(row.total_price || 0);
      giftCount += Number(row.quantity || 1);
    });

    let newFollowers = 0;
    const { count: followersNow } = await supabase
      .from("follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("following_id", live.host_id);
    if (followersNow != null && followersAtStartRef.current != null) {
      newFollowers = Math.max(0, followersNow - followersAtStartRef.current);
    }

    // Ventes : meilleure tentative, nécessite une colonne orders.live_id. Sinon « — » est affiché.
    let sales: HostEndStats["sales"] = null;
    if (isSellerLive) {
      const { data: orderRows, error: ordersError } = await supabase.from("orders").select("*").eq("live_id", live.id);
      if (!ordersError && orderRows) {
        const amount = orderRows.reduce(
          (sum, row) => sum + Number(row.total_amount ?? row.total ?? row.total_price ?? 0),
          0
        );
        sales = { count: orderRows.length, amount: amount > 0 ? amount : null };
      }
    }

    return {
      durationSeconds,
      peakViewers: Math.max(peakViewersRef.current, liveViewerCount, presenceViewers.length),
      likes: likeCount,
      newFollowers,
      giftCoins,
      giftCount,
      sales,
      showSales: isSellerLive,
    };
  };

  // Statistiques affichées dans la feuille « … » de l'hôte
  useEffect(() => {
    if (!isHost || !isMoreOpen || !live?.id) return;
    let cancelled = false;
    setLiveStats(null);
    void buildHostStats().then((stats) => {
      if (!cancelled) setLiveStats(stats);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, isMoreOpen, live?.id]);

  // TERMINER LE LIVE
  const handleEndLive = async () => {
    if (!live || !isHost) return;

    const { error } = await supabase
      .from("lives")
      .update({ status: "ended" })
      .eq("id", live.id);

    if (error) {
      alert("Impossible de terminer le live.");
      console.error(error);
      return;
    }

    // Le bilan remplace la page : la caméra et le micro de l'hôte sont coupés.
    setHostStats(await buildHostStats());
  };

  // ACHETER LE PRODUIT
  const handleBuyProduct = () => {
    if (!live?.product?.id) return;

    router.push(`/shop/${live.product.id}`);
  };

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-black">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
      </div>
    );
  }

  if (!live) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-black px-6 text-center">
        <p className="mb-3 text-lg font-bold text-white">
          Impossible d'ouvrir ce live
        </p>

        <p className="break-words text-sm text-red-400">
          {liveErrorMessage || "Aucune information disponible."}
        </p>

        <button
          onClick={() => router.replace("/")}
          className="mt-6 rounded-full bg-white/10 px-6 py-3 text-white"
        >
          Retour à l'accueil
        </button>
      </div>
    );
  }

  if (hostStats) {
    return (
      <LiveEndHostScreen
        hostName={hostName}
        hostAvatar={live.profiles?.avatar_url}
        stats={hostStats}
        onClose={() => router.replace("/")}
      />
    );
  }

  if (endedForViewer) {
    const startedRaw = live.started_at || live.created_at;
    const startedMs = startedRaw ? new Date(startedRaw).getTime() : NaN;
    return (
      <LiveEndViewerScreen
        hostName={hostName}
        hostAvatar={live.profiles?.avatar_url}
        durationSeconds={Number.isFinite(startedMs) ? Math.max(0, Math.round((Date.now() - startedMs) / 1000)) : null}
        likes={likeCount}
        canFollow={!!currentUser && !isHost}
        isFollowing={isFollowing}
        followLoading={followLoading}
        onFollow={() => void handleFollow()}
        onClose={() => router.replace("/")}
      />
    );
  }

  if (accessDenied) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-black px-8 text-center text-white">
        <p className="text-lg font-extrabold">
          {accessDenied === "blocked" ? "Tu ne peux plus rejoindre ce live" : "Live réservé aux abonnés"}
        </p>
        <p className="mt-2 text-sm text-white/60">
          {accessDenied === "blocked"
            ? "L’hôte t’a retiré de ce direct."
            : `Abonne-toi à ${hostName} pour rejoindre ce direct.`}
        </p>
        {accessDenied === "followers" && currentUser && (
          <button
            type="button"
            disabled={followLoading}
            onClick={async () => {
              await handleFollow();
              setAccessDenied(null);
            }}
            className="mt-6 rounded-full bg-moshi-gradient px-8 py-3 text-sm font-extrabold disabled:opacity-60"
          >
            Suivre {hostName}
          </button>
        )}
        <button type="button" onClick={() => router.replace("/")} className="mt-3 rounded-full bg-white/10 px-8 py-3 text-sm font-bold">
          Retour à l’accueil
        </button>
      </div>
    );
  }

  const commentLockedMessage =
    currentUser && !isHost && !isModerator
      ? getCommentBlockReason({
          settings: liveSettings,
          userId: currentUser.id,
          isFollowing,
          isPrivileged: false,
          lastSentAt: 0,
          content: "",
        })
      : null;

  return (
    <main
      className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden bg-black text-white"
      onClick={handleScreenTap}
      data-live-tap-area
    >
      <LiveKitRoomComponent
        roomName={`live-${live.id}`}
        participantName={userName}
        isHost={isHost}
        onControlsReady={setMediaControls}
        onViewerCountChange={setLiveViewerCount}
        videoFilter={isHost ? buildFilterCss(liveSettings.filterId, liveSettings.beauty) : undefined}
      />

      <div className="pointer-events-none absolute inset-0 z-[5] bg-gradient-to-b from-black/45 via-transparent to-black/65" />

      {visibleGiftBanners.map((gift, index) => (
        <GiftAnimation
          key={`banner-${gift.id}`}
          gift={{ ...gift, presentationType: "banner" }}
          stackIndex={index}
          onComplete={() => finishGiftAnimation("banner", gift.id)}
        />
      ))}
      {activePremiumGift && (
        <GiftAnimation
          key={`premium-${activePremiumGift.id}`}
          gift={{ ...activePremiumGift, presentationType: "overlay" }}
          onComplete={() => finishGiftAnimation("overlay", activePremiumGift.id)}
        />
      )}
      {activeEliteGift && (
        <GiftAnimation
          key={`elite-${activeEliteGift.id}`}
          gift={{ ...activeEliteGift, presentationType: "fullscreen" }}
          onComplete={() => finishGiftAnimation("fullscreen", activeEliteGift.id)}
        />
      )}

      <LiveTopBar
        liveId={live.id}
        hostId={live.host_id}
        hostName={hostName}
        hostAvatar={live.profiles?.avatar_url}
        hostCountry={live.profiles?.country}
        hostVerified={!!(live.profiles?.is_verified || live.profiles?.role === "admin")}
        isHost={isHost}
        isModerator={isModerator}
        likeCount={likeCount}
        viewerCount={Math.max(liveViewerCount, presenceViewers.length)}
        topDonors={topDonors}
        isFollowing={isFollowing}
        followLoading={followLoading}
        followConfirmationVisible={followConfirmationVisible}
        onFollow={handleFollow}
        onClose={() => (isHost ? setIsEndLiveConfirmOpen(true) : router.back())}
      />

      <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
        {hearts.map((heart) => {
          const gradientId = `heart-${String(heart.id).replace(
            /[^a-zA-Z0-9]/g,
            ""
          )}`;

          return (
            <div
              key={heart.id}
              className="absolute"
              style={{
                left: heart.x,
                top: heart.y,
                transform: "translate(-50%, -50%)",
              }}
            >
              <svg
                width="38"
                height="38"
                viewBox="0 0 24 24"
                style={{
                  filter: `drop-shadow(0 0 8px ${heart.colorStart})`,
                  animation: "moshi-live-heart 2.2s ease-out forwards",
                }}
              >
                <defs>
                  <linearGradient
                    id={gradientId}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor={heart.colorStart} />
                    <stop offset="100%" stopColor={heart.colorEnd} />
                  </linearGradient>
                </defs>

                <path
                  d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"
                  fill={`url(#${gradientId})`}
                />
                <Image src="/brand/moshi-mark.png" alt="" width={18} height={18} className="absolute -bottom-2 -right-2 rounded-full bg-black/70 p-0.5" unoptimized />
              </svg>
            </div>
          );
        })}
      </div>
      <style jsx>{`@keyframes moshi-live-heart { 0% { opacity: 0; transform: translate(-50%, -20%) scale(.35) rotate(-12deg); } 15% { opacity: 1; transform: translate(-50%, -60%) scale(1.15) rotate(8deg); } 75% { opacity: 1; transform: translate(-50%, -190%) scale(1) rotate(-5deg); } 100% { opacity: 0; transform: translate(-50%, -260%) scale(.8) rotate(10deg); } }`}</style>

      <LiveChatFeed
        liveId={live.id}
        hostId={live.host_id}
        moderatorIds={moderatorIds}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
        isModerator={isModerator}
        messages={messages}
        activeMenuId={activeCommentMenuId}
        onMenuChange={setActiveCommentMenuId}
        busy={commentActionLoading}
        onReply={handleReplyToComment}
        onReport={(message) => void handleReportComment(message)}
        onFollowAuthor={(message) => void handleFollowCommentAuthor(message)}
        onTranslate={handleTranslateComment}
        onDelete={handleDeleteLiveComment}
        bottom={isSellerLive && live.product ? "calc(max(env(safe-area-inset-bottom),10px) + 54px + 84px)" : "76px"}
        pinned={liveSettings.pinned}
        canHostActions={isHost}
        mutedIds={liveSettings.muted.map((user) => user.id)}
        onPin={(message) => void pinComment(message)}
        onUnpin={unpinComment}
        onMuteAuthor={(message) => { void toggleMuteUser(authorRef(message)); setActiveCommentMenuId(null); }}
        onBlockAuthor={(message) => { void blockUser(authorRef(message)); setActiveCommentMenuId(null); }}
      />

      {pendingCommentDeletion && (
        <div className="absolute inset-0 z-[110] flex items-center justify-center bg-black/75 p-5 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="delete-live-comment-title" className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#111111] p-5 shadow-2xl">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-red-500/15 text-red-300"><ShieldCheck size={22} /></div>
            <h2 id="delete-live-comment-title" className="text-base font-extrabold text-white">Supprimer ce commentaire ?</h2>
            <p className="mt-2 rounded-xl bg-white/[0.06] p-3 text-xs leading-relaxed text-white/70">{pendingCommentDeletion.text}</p>
            <p className="mt-2 text-[10px] text-white/45">Ce commentaire sera retiré de l’écran de tous les spectateurs actuellement connectés.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" disabled={commentActionLoading} onClick={() => setPendingCommentDeletion(null)} className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-xs font-bold text-white/80 disabled:opacity-50">Annuler</button>
              <button type="button" disabled={commentActionLoading} onClick={() => void confirmDeleteLiveComment()} className="rounded-xl bg-gradient-to-r from-red-600 to-pink-600 px-3 py-3 text-xs font-extrabold text-white disabled:opacity-50">{commentActionLoading ? "Suppression…" : "Supprimer"}</button>
            </div>
          </section>
        </div>
      )}

      {isSellerLive && live.product && (
        <LiveProductCard product={live.product} isHost={isHost} onBuy={isHost ? () => void openLiveProducts() : handleBuyProduct} />
      )}

      {activePoll && (
        <LivePollCard
          poll={activePoll}
          counts={pollCounts}
          myVote={myPollVote}
          canVote={!isHost && !!currentUser}
          isHost={isHost}
          onVote={(optionId) => void handleVotePoll(optionId)}
          onClosePoll={closePoll}
          onRemovePoll={removePoll}
        />
      )}

      <LiveBottomBar
        isHost={isHost}
        isModerator={isModerator}
        chatMessage={chatMessage}
        onChatChange={setChatMessage}
        onSend={() => void handleSendMessage()}
        onGift={() => setIsGiftPanelOpen(true)}
        onShare={handleShare}
        onMore={() => setIsMoreOpen(true)}
        onLike={() => void handleQuickLike()}
        likeCount={likeCount}
        showShop={isSellerLive}
        hasPinnedProduct={!!live.product}
        commentLockedMessage={commentLockedMessage}
        composeSignal={composeSignal}
        micEnabled={!!mediaControls?.microphoneEnabled}
        onToggleMic={() => void mediaControls?.toggleMicrophone()}
        onInteract={() => setIsInteractOpen(true)}
        onShop={() => (isHost ? void openLiveProducts() : setIsShopSheetOpen(true))}
      />

      <LiveShopSheet
        open={isShopSheetOpen && !isHost}
        onClose={() => setIsShopSheetOpen(false)}
        hostId={live.host_id}
        pinnedProductId={live.product?.id ?? null}
        onBuy={(productId) => router.push(`/shop/${productId}`)}
      />

      {isEndLiveConfirmOpen && isHost && (
        <div className="absolute inset-0 z-[95] flex items-center justify-center bg-black/65 px-6 backdrop-blur-sm" onClick={() => setIsEndLiveConfirmOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="end-live-title" className="w-full max-w-xs rounded-3xl border border-white/10 bg-zinc-950 p-5 text-center shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-300"><X size={21} /></div>
            <h2 id="end-live-title" className="text-base font-bold text-white">Terminer le live ?</h2>
            <p className="mt-1 text-xs text-white/60">Les spectateurs ne pourront plus rejoindre ce direct.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setIsEndLiveConfirmOpen(false)} className="rounded-full bg-white/10 px-4 py-2.5 text-xs font-semibold text-white">Annuler</button>
              <button type="button" onClick={() => { setIsEndLiveConfirmOpen(false); void handleEndLive(); }} className="rounded-full bg-gradient-to-r from-violet-600 to-pink-500 px-4 py-2.5 text-xs font-bold text-white">Terminer</button>
            </div>
          </section>
        </div>
      )}

      {!isHost && !isModerator && isMoreOpen && (
        <div className="absolute inset-0 z-[70] flex items-end bg-black/55" onClick={() => setIsMoreOpen(false)}>
          <section className="w-full rounded-t-3xl border-t border-white/10 bg-zinc-950/95 p-5 pb-[max(env(safe-area-inset-bottom),24px)] backdrop-blur-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><div><p className="text-sm font-extrabold text-white">Plus d’options</p><p className="mt-0.5 text-[10px] text-white/45">Interactions du live</p></div><button type="button" onClick={() => setIsMoreOpen(false)} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X size={17}/></button></div>
            <button type="button" onClick={() => { setIsMoreOpen(false); void handleRequestToJoin(); }} disabled={guestRequestLoading || guestRequestSent} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left disabled:opacity-60">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-violet-600/35 to-pink-500/35 text-moshi-pink"><UserPlus size={19}/></span>
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-white">{guestRequestSent ? "Demande envoyée" : "Demander à rejoindre"}</span><span className="mt-0.5 block text-[10px] text-white/45">{guestRequestLoading ? "Envoi de la demande…" : "Rejoindre le direct en tant qu’invité"}</span></span><span className="text-xs text-white/50">›</span>
            </button>
            <button type="button" onClick={handleShare} className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Share2 size={18}/></span><span className="text-xs font-bold text-white">Partager le live</span></button>
            <button type="button" onClick={() => { setIsMoreOpen(false); setIsQuestionsOpen(true); }} className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><HelpCircle size={18}/></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-white">Poser une question</span><span className="mt-0.5 block text-[10px] text-white/45">Envoyée à l’hôte</span></span></button>
          </section>
        </div>
      )}
      {isModerator && !isHost && isMoreOpen && (
        <div
          className="absolute inset-0 z-[70] flex items-end bg-black/55"
          onClick={() => setIsMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-white/10 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),24px)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                Plus d'options
              </h2>

              <button onClick={() => setIsMoreOpen(false)}>
                <X size={22} />
              </button>
            </div>

            <div className="space-y-5">
              {isHost && (
                <section>
                  <div className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">Audio et vidéo</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={!mediaControls} onClick={() => void mediaControls?.toggleMicrophone()} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs disabled:opacity-40">
                      {mediaControls?.microphoneEnabled ? <Mic size={18} /> : <MicOff size={18} />}
                      {mediaControls?.microphoneEnabled ? "Couper le micro" : "Activer le micro"}
                    </button>
                    <button type="button" disabled={!mediaControls} onClick={() => void mediaControls?.toggleCamera()} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs disabled:opacity-40">
                      {mediaControls?.cameraEnabled ? <Camera size={18} /> : <CameraOff size={18} />}
                      {mediaControls?.cameraEnabled ? "Couper la caméra" : "Activer la caméra"}
                    </button>
                    <button type="button" disabled={!mediaControls} onClick={() => void mediaControls?.flipCamera()} className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs disabled:opacity-40">
                      <RefreshCw size={18} /> Retourner la caméra
                    </button>
                  </div>
                </section>
              )}
              <section>
                <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">
                  <Users size={13} /> Gestion du direct
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {isSellerLive && isHost && <button type="button" onClick={() => { setIsMoreOpen(false); void openLiveProducts(); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><Package size={22} /><span className="text-[11px]">Produits</span></button>}
                  <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-invite")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><UserPlus size={22} /><span className="text-[11px]">Invités</span></button>
                  <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-guests")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><Users size={22} /><span className="text-[11px]">Liste invités</span></button>
                  {isHost && <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-match")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><BoxingGloves /><span className="text-[11px]">Match</span></button>}
                  <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-guest-requests")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <ClipboardList size={22} /><span className="text-[11px]">Demandes</span>
                  </button>
                  {isHost && (
                    <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-moderators")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                      <ShieldCheck size={22} /><span className="text-[11px]">Modérateurs</span>
                    </button>
                  )}
                  {isHost && <button type="button" onClick={() => { setIsMoreOpen(false); setIsSettingsOpen(true); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><Settings size={22} /><span className="text-[11px]">Réglages</span></button>}
                  <button type="button" onClick={() => { setIsMoreOpen(false); setIsViewersOpen(true); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><Eye size={22} /><span className="text-[11px]">Spectateurs</span></button>
                  {isHost && <button type="button" onClick={() => { setIsMoreOpen(false); setIsPollComposerOpen(true); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><BarChart3 size={22} /><span className="text-[11px]">Sondage</span></button>}
                  {isHost && <button type="button" onClick={() => { setIsMoreOpen(false); setIsQuestionsOpen(true); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><HelpCircle size={22} /><span className="text-[11px]">Questions</span></button>}
                  <button type="button" onClick={() => { setIsMoreOpen(false); setIsSoundboardOpen(true); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <Music size={22} /><span className="text-[11px]">Musique</span>
                  </button>
                </div>
              </section>

              {isHost && isSellerLive && (
                <section>
                  <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">
                    <ShoppingBag size={13} /> Espace vendeur
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => router.push("/seller")} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                      <Store size={22} /><span className="text-[11px]">Ma boutique</span>
                    </button>
                    <button type="button" onClick={() => router.push("/seller/orders")} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                      <ClipboardList size={22} /><span className="text-[11px]">Commandes</span>
                    </button>
                  </div>
                </section>
              )}
            </div>

            <button
              onClick={handleShare}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-3 text-sm font-semibold"
            >
              {shareCopied ? (
                <Check size={18} />
              ) : (
                <Copy size={18} />
              )}

              {shareCopied
                ? "Lien copié"
                : "Copier le lien du live"}
            </button>
          </div>
        </div>
      )}

      {isHost && isLiveProductsOpen && (
        <div className="absolute inset-0 z-[85] flex items-end bg-black/65" onClick={() => setIsLiveProductsOpen(false)}>
          <section className="max-h-[78dvh] w-full overflow-y-auto rounded-t-3xl border-t border-white/15 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),24px)] text-white" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold">Produits du live</h2>
                <p className="text-xs text-white/60">Épingle ou remplace un produit sans interrompre la vidéo.</p>
              </div>
              <button type="button" onClick={() => setIsLiveProductsOpen(false)} aria-label="Fermer"><X size={22} /></button>
            </div>
            {live.product && (
              <button type="button" disabled={liveProductSaving} onClick={() => void handlePinLiveProduct(null)} className="mb-3 w-full rounded-xl border border-moshi-pink/40 bg-moshi-pink/10 px-4 py-3 text-left text-sm font-semibold text-white disabled:opacity-50">
                Retirer le produit actuellement épinglé
              </button>
            )}
            {liveProductsLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-white/70"><span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />Chargement des produits…</div>
            ) : liveSellerProducts.length === 0 ? (
              <div className="rounded-2xl bg-white/5 p-5 text-center">
                <Package className="mx-auto mb-2 text-white/60" size={28} />
                <p className="text-sm font-semibold">Aucun produit disponible</p>
                <p className="mt-1 text-xs text-white/55">Ajoute des produits en stock dans ta boutique pour les présenter ici.</p>
                <button type="button" onClick={() => router.push("/seller")} className="mt-4 rounded-full bg-gradient-to-r from-moshi-pink to-moshi-purple px-5 py-2.5 text-xs font-bold">Ouvrir ma boutique</button>
              </div>
            ) : (
              <div className="space-y-2">
                {liveSellerProducts.map((product) => {
                  const isPinned = live.product?.id === product.id;
                  const image = Array.isArray(product.images) ? product.images.find((item: any) => typeof item === "string" ? item.trim() : typeof item?.url === "string" && item.url.trim()) : null;
                  const imageUrl = typeof image === "string" ? image : image?.url || null;
                  return (
                    <button key={product.id} type="button" disabled={liveProductSaving} onClick={() => void handlePinLiveProduct(product)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left disabled:opacity-50", isPinned ? "border-moshi-purple bg-moshi-purple/20" : "border-white/10 bg-white/5")}>
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
                        {imageUrl ? <Image src={imageUrl} alt={product.title} width={56} height={56} className="h-full w-full object-cover" unoptimized /> : <Package size={22} className="text-white/50" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{product.title}</p>
                        <p className="text-xs text-white/70">{Number(product.price || 0).toLocaleString("fr-FR")} {product.currency || "XOF"} · Stock : {product.stock}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-bold">{isPinned ? "Épinglé ✓" : "Épingler"}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {liveProductSaving && <p className="mt-3 text-center text-xs text-white/60">Mise à jour du produit…</p>}
          </section>
        </div>
      )}

      {/* 6. Afficher le panneau de gestion des modérateurs */}
      <LiveModeratorManager
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
      />

      {/* 5. Donner les droits de gestion aux modérateurs */}
      <LiveInvitePanel
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
        isModerator={isModerator}
      />

      <LiveGuestManager
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
        isModerator={isModerator}
      />

      <LiveGuestRequestsPanel
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
        isModerator={isModerator}
      />

      <LiveMatchPanel
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
      />

      {/* 7. Autoriser l'ouverture du panneau Cadeaux pour tous */}
      <GiftPanel
        isOpen={isGiftPanelOpen}
        onClose={() => setIsGiftPanelOpen(false)}
        onSendGift={(gift, quantity, recipientId) =>
          handleSendGift(
            gift as unknown as GiftItem,
            quantity,
            recipientId
          )
        }
        balance={walletBalance}
        liveId={live.id}
      />

      <LiveHostMoreSheet
        open={isHost && isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        cameraEnabled={!!mediaControls?.cameraEnabled}
        mediaReady={!!mediaControls}
        onToggleCamera={() => void mediaControls?.toggleCamera()}
        onBeauty={() => setIsBeautyOpen(true)}
        stats={liveStats}
        onFlip={() => void mediaControls?.flipCamera()}
        onSound={() => setIsSoundboardOpen(true)}
        onGifts={() => setIsGiftPanelOpen(true)}
        onComment={() => setComposeSignal((value) => value + 1)}
        onViewers={() => setIsViewersOpen(true)}
        onQuestions={() => setIsQuestionsOpen(true)}
        onShare={handleShare}
        onShop={isSellerLive ? () => void openLiveProducts() : undefined}
        onAdmin={() => setIsSettingsOpen(true)}
        onInvite={() => window.dispatchEvent(new Event("moshi-open-invite"))}
        onGuests={() => window.dispatchEvent(new Event("moshi-open-guests"))}
        onGuestRequests={() => window.dispatchEvent(new Event("moshi-open-guest-requests"))}
        onMatch={() => window.dispatchEvent(new Event("moshi-open-match"))}
        onSellerSpace={isSellerLive ? () => router.push("/seller") : undefined}
      />

      <LiveInteractSheet
        open={isHost && isInteractOpen}
        onClose={() => setIsInteractOpen(false)}
        onPoll={() => setIsPollComposerOpen(true)}
        onQuestions={() => setIsQuestionsOpen(true)}
        onSound={() => setIsSoundboardOpen(true)}
        onGuests={() => window.dispatchEvent(new Event("moshi-open-guests"))}
        onBeauty={() => setIsBeautyOpen(true)}
        onShare={handleShare}
      />

      <LiveBeautySheet
        open={isHost && isBeautyOpen}
        onClose={() => setIsBeautyOpen(false)}
        filterId={liveSettings.filterId}
        beauty={liveSettings.beauty}
        onChange={(filterId, beauty) => void updateLiveSettings({ ...settingsRef.current, filterId, beauty })}
      />

      <LiveSettingsSheet
        onOpenModerators={() => window.dispatchEvent(new Event("moshi-open-moderators"))}
        open={isHost && isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={liveSettings}
        saving={settingsSaving}
        onChange={(next) => void handleSettingsChange(next)}
      />

      <LiveViewersSheet
        open={(isHost || isModerator) && isViewersOpen}
        onClose={() => setIsViewersOpen(false)}
        viewers={presenceViewers}
        totalCount={liveViewerCount}
        canManage={isHost}
        moderatorIds={moderatorIds}
        currentUserId={currentUser?.id ?? null}
        mutedIds={liveSettings.muted.map((user) => user.id)}
        onMute={(viewer) => void toggleMuteUser(viewer.userId ? { id: viewer.userId, name: viewer.name } : null)}
        onBlock={(viewer) => void blockUser(viewer.userId ? { id: viewer.userId, name: viewer.name } : null)}
      />

      <LivePollComposer
        open={isHost && isPollComposerOpen}
        onClose={() => setIsPollComposerOpen(false)}
        hasActivePoll={!!activePoll}
        onLaunch={(poll) => void launchPoll(poll)}
      />

      <LiveQuestionsSheet
        open={isQuestionsOpen}
        onClose={() => setIsQuestionsOpen(false)}
        supabase={supabase}
        liveId={live.id}
        currentUserId={currentUser?.id ?? null}
        isHost={isHost}
        onPin={(question) => void pinComment(question)}
      />

      <Soundboard
        isOpen={isHost && isSoundboardOpen}
        onClose={() => setIsSoundboardOpen(false)}
        liveId={live.id}
        canUseSoundboard={isHost}
      />
    </main>
  );
}