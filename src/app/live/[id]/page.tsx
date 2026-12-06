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
import Link from "next/link";
import dynamic from "next/dynamic";

import { createClient } from "@/lib/supabase/client";
import LiveModeratorManager from "@/components/live/LiveModeratorManager";
import LiveRoleBadge from "@/components/live/LiveRoleBadge"; // 1. Import ajouté
import VerifiedBadge from "@/components/ui/VerifiedBadge";

import {
  Eye,
  Heart,
  ShoppingBag,
  Mic,
  MicOff,
  Camera,
  CameraOff,
  UserPlus,
  Users,
  ShieldCheck,
  Gift,
  MoreHorizontal,
  Send,
  Smile,
  Crown,
  Music,
  Share2,
  X,
  Package,
  ClipboardList,
  Store,
  Copy,
  Check,
  // ShieldCheck retiré de l'import
} from "lucide-react";

import { cn, getFlag } from "@/lib/utils";
import GiftPanel from "@/components/live/GiftPanel";
import GiftAnimation from "@/components/live/GiftAnimation";
import Soundboard from "@/components/live/Soundboard";
import LiveInvitePanel from "@/components/live/LiveInvitePanel";
import LiveGuestManager from "@/components/live/LiveGuestManager";
import LiveGuestRequestsPanel from "@/components/live/LiveGuestRequestsPanel";
import LiveMatchPanel, { BoxingGloves } from "@/components/live/LiveMatchPanel";
import LiveTapSync from "@/components/live/LiveTapSync";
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
  userId?: string;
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

const DEFAULT_GIFT_ANIMATION_CONFIG: GiftAnimationConfig = {
  combo_window_ms: 5000,
  max_pending_animations: 10,
  max_visible_banners: 3,
  max_visible_overlays: 1,
  max_visible_fullscreen: 1,
};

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
  soundUrl?: string | null;
  animationStyle: string | null;
}

export default function LiveRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const supabase = useMemo(() => createClient(), []);
  const { settings: moshiSettings } = useMoshiSettings();

  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatChannelRef = useRef<RealtimeChannel | null>(null);
  const commentLongPressRef = useRef<number | null>(null);
  const giftChannelRef = useRef<RealtimeChannel | null>(null);
  const pendingGiftRequestRef = useRef<{ signature: string; requestId: string } | null>(null);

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
  const [liveSellerProducts, setLiveSellerProducts] = useState<any[]>([]);
  const [liveProductsLoading, setLiveProductsLoading] = useState(false);
  const [liveProductSaving, setLiveProductSaving] = useState(false);

  const [giftBannerQueue, setGiftBannerQueue] = useState<GiftAnimationItem[]>([]);
  const [giftPremiumQueue, setGiftPremiumQueue] = useState<GiftAnimationItem[]>([]);
  const [giftEliteQueue, setGiftEliteQueue] = useState<GiftAnimationItem[]>([]);
  const [giftAnimationConfig, setGiftAnimationConfig] = useState<GiftAnimationConfig>(DEFAULT_GIFT_ANIMATION_CONFIG);
  const giftAnimationConfigRef = useRef<GiftAnimationConfig>(DEFAULT_GIFT_ANIMATION_CONFIG);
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

  const activePremiumGift = giftAnimationConfig?.max_visible_overlays ? giftPremiumQueue[0] ?? null : null;
  const activeEliteGift = giftAnimationConfig?.max_visible_fullscreen ? giftEliteQueue[0] ?? null : null;
  const visibleGiftBanners = giftBannerQueue.slice(0, giftAnimationConfig?.max_visible_banners ?? 0);

  const hostName =
    live?.profiles?.full_name ||
    live?.profiles?.username ||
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

  // GESTION DES J'AIME
  const handleScreenTap = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;

    if (
      target.closest("button") ||
      target.closest("input") ||
      target.closest("a") ||
      target.closest("[data-no-heart]")
    ) {
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();

    const gradients = [
      { start: "#FF39B8", end: "#B026FF" },
      { start: "#FF58D0", end: "#8B35FF" },
      { start: "#F725A5", end: "#6D28D9" },
      { start: "#FF72C6", end: "#A855FF" },
    ];

    const gradient =
      gradients[Math.floor(Math.random() * gradients.length)];

    const heart: HeartParticle = {
      id: Date.now() + Math.random(),
      // Les cœurs apparaissent toujours depuis le coin inférieur droit,
      // indépendamment de la zone de l'écran touchée.
      x: rect.width - 46,
      y: rect.height - 112,
      colorStart: gradient.start,
      colorEnd: gradient.end,
    };

    if (!moshiSettings.reducedMotion) {
      setHearts((previous) => [...previous, heart]);
    }

    if (currentUser && id) {
      void supabase
        .rpc("increment_live_like", {
          p_live_id: id,
        })
        .then(({ data, error }) => {
          if (error) {
            console.error("Erreur enregistrement J'aime :", error);
            return;
          }

          setLikeCount(Number(data || 0));
        });
    }

    if (!moshiSettings.reducedMotion) {
      window.setTimeout(() => {
        setHearts((previous) =>
          previous.filter((item) => item.id !== heart.id)
        );
      }, 2200);
    }
  };

  // LIKE VIA LE BOUTON CŒUR DE LA BARRE SPECTATEUR
  const handleQuickLike = async () => {
    if (!currentUser || !id) {
      if (!currentUser) router.push("/auth/login");
      return;
    }

    const { data, error } = await supabase.rpc("increment_live_like", {
      p_live_id: id,
    });

    if (error) {
      console.error("Erreur enregistrement J'aime :", error);
      return;
    }

    setLikeCount(Number(data || 0));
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

        if (user) {
          const { data: userProfile } = await supabase
            .from("profiles")
             .select("role, username, full_name, avatar_url")
            .eq("id", user.id)
            .maybeSingle();

          if (cancelled) return;

          setIsAdmin(userProfile?.role === "admin");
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

            if (!cancelled) {
              setIsFollowing(!!follow);
            }
          }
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
  }, [id, router, supabase, loadTopDonors]);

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

  // SYNCHRONISATION DES J'AIME EN TEMPS RÉEL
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
          };

          setLikeCount(Number(updatedLive.like_count || 0));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, supabase]);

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
        const { data: profile } = await supabase.from("profiles").select("username,full_name,avatar_url").eq("id", record.user_id).maybeSingle();
        const incoming: ChatMessage = {
          id: record.id,
          userId: record.user_id,
          name: profile?.full_name || profile?.username || "Viewer",
          text: record.content,
          avatar: profile?.avatar_url || null,
        };
        setMessages((previous) => previous.some((item) => item.id === incoming.id) ? previous : [...previous, incoming]);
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
        .select("id,username,full_name,avatar_url")
        .in("id", userIds);
      if (historyCancelled) return;
      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      const history: ChatMessage[] = rows.map((row) => {
        const profile = profileMap.get(row.user_id);
        return {
          id: row.id,
          userId: row.user_id,
          name: profile?.full_name || profile?.username || "Viewer",
          text: row.content,
          avatar: profile?.avatar_url || null,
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
  }, [id, supabase, userName, userAvatar]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    giftAnimationConfigRef.current = DEFAULT_GIFT_ANIMATION_CONFIG;
    setGiftAnimationConfig(DEFAULT_GIFT_ANIMATION_CONFIG);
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
          supabase.from("gifts").select("name,icon,icon_url,animation_url,model_url,price,category,animation_duration_ms,sound_key,sound_url,animation_style").eq("id", giftRow.gift_id).maybeSingle(),
          supabase.from("profiles").select("username,full_name,avatar_url").eq("id", giftRow.sender_id).maybeSingle(),
        ]);
        if (!gift?.name) return;

        const { data: tier } = await supabase
          .from("gift_tiers")
          .select("type_animation")
          .lte("price_min", Number(gift.price || 0))
          .gte("price_max", Number(gift.price || 0))
          .order("sort_order", { ascending: true })
          .limit(1)
          .maybeSingle();
        const presentation = tier?.type_animation;
        const validPresentation = presentation === "banner" || presentation === "overlay" || presentation === "fullscreen";
        const senderName = sender?.full_name || sender?.username || "Un spectateur";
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
          animationTier: presentation || null,
          animationDurationMs: Number(gift.animation_duration_ms || 0),
          soundKey: gift.sound_key || null,
          soundUrl: gift.sound_url || null,
          animationStyle: gift.animation_style || null,
        };

        let animationConfig = giftAnimationConfigRef.current;
        if (validPresentation && !animationConfig) {
          const { data: configData } = await supabase.from("gift_animation_config")
            .select("combo_window_ms,max_pending_animations,max_visible_banners,max_visible_overlays,max_visible_fullscreen")
            .eq("id", true)
            .maybeSingle();
          if (configData) {
            animationConfig = { ...DEFAULT_GIFT_ANIMATION_CONFIG, ...(configData as GiftAnimationConfig), combo_window_ms: Number(configData.combo_window_ms) > 0 ? Number(configData.combo_window_ms) : 5000, max_pending_animations: 10, max_visible_banners: 3, max_visible_overlays: 1, max_visible_fullscreen: 1 };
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
            // Réserver d'abord une place à l'effet Premium, puis ajouter son bandeau si la file le permet.
            let added = 0;
            if (pendingCount + added < animationConfig.max_pending_animations) {
              giftQueueCountRef.current += 1;
              added += 1;
              setGiftPremiumQueue((previous) => [...previous, { ...animation, presentationType: "overlay" }]);
            }
            if (pendingCount + added < animationConfig.max_pending_animations) {
              giftQueueCountRef.current += 1;
              setGiftBannerQueue((previous) => [...previous, { ...animation, presentationType: "banner" }]);
            }
          } else {
            // Même priorité pour l'effet Elite : ne jamais dépasser la capacité totale de la file.
            let added = 0;
            if (pendingCount + added < animationConfig.max_pending_animations) {
              giftQueueCountRef.current += 1;
              added += 1;
              setGiftEliteQueue((previous) => [...previous, { ...animation, presentationType: "fullscreen" }]);
            }
            if (pendingCount + added < animationConfig.max_pending_animations) {
              giftQueueCountRef.current += 1;
              setGiftBannerQueue((previous) => [...previous, { ...animation, presentationType: "banner" }]);
            }
          }
        }

        const giftMessage: ChatMessage = {
          id: `gift-${giftRow.id}`,
          name: senderName,
          text: `a envoyé ${animation.quantity > 1 ? `${animation.quantity} × ` : ""}${animation.name} !`,
          avatar: sender?.avatar_url || null,
          isGift: true,
          userId: giftRow.sender_id,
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

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ENVOYER UN MESSAGE
  const handleSendMessage = async () => {
    const content = chatMessage.trim().slice(0, 500);
    if (!content || !currentUser?.id || !id) return;
    if (!chatReady || !chatChannelRef.current) {
      alert("Connexion au chat en cours. Réessaie dans un instant.");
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

  // PARTAGER LE LIVE
  const handleShare = async () => {
    const url = window.location.href;

    try {
      if (navigator.share) {
        await navigator.share({
          title: `Live de ${hostName}`,
          text: "Rejoins-moi sur ce live Moshi !",
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        try {
          await navigator.clipboard.writeText(url);
          setShareCopied(true);
          window.setTimeout(() => setShareCopied(false), 2000);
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

    router.replace("/");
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

  return (
    <main
      className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden bg-black text-white"
      onClick={handleScreenTap}
      data-live-tap-area
    >
      <LiveTapSync liveId={live.id} />

      <LiveKitRoomComponent
        roomName={`live-${live.id}`}
        participantName={userName}
        isHost={isHost}
        onControlsReady={setMediaControls}
        onViewerCountChange={setLiveViewerCount}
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

      <header className="pointer-events-none absolute left-0 right-0 top-0 z-30 px-3 pt-[max(env(safe-area-inset-top),12px)]">
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex min-w-0 max-w-[55%] items-center gap-2 rounded-full border border-white/10 bg-black/40 p-1.5 pr-3 backdrop-blur-xl">
            <Link href={`/profile/${live.host_id}?returnToLive=${live.id}`} className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/25 bg-zinc-800" aria-label={`Voir le profil de ${hostName}`}>
              {live.profiles?.avatar_url ? <Image src={live.profiles.avatar_url} alt={hostName} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-sm font-bold">{hostName.charAt(0)}</span>}
            </Link>
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1">
                <p className="max-w-[145px] truncate text-xs font-bold text-white">{hostName}</p>
                {(live.profiles?.is_verified || live.profiles?.role === "admin") && <VerifiedBadge size={16} />}
                {isHost && <LiveRoleBadge role="host" compact />}
              </div>
              <p className="mt-0.5 text-[10px] leading-none text-white/75">♥ {likeCount.toLocaleString("fr-FR")} J’aime</p>
            </div>
            {!isHost && (!isFollowing || followConfirmationVisible) && <button type="button" onClick={handleFollow} disabled={followLoading || isFollowing} className={"ml-1 shrink-0 rounded-full px-2.5 py-1.5 text-[9px] font-extrabold text-white transition-all duration-300 disabled:opacity-70 " + (isFollowing ? "bg-white/15 text-white/75" : "bg-gradient-to-r from-violet-600 via-fuchsia-500 to-sky-500")}>{followLoading ? "…" : isFollowing ? "Suivi ✓" : "+ Suivre"}</button>}
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-2">
            <div className="flex -space-x-2">
              {topDonors.slice(0,3).map((donor) => (
                <div key={donor.id} className="relative h-6 w-6 overflow-hidden rounded-full border-2 border-zinc-950 bg-zinc-700">
                  {donor.avatar_url ? <Image src={donor.avatar_url} alt={donor.username || "Spectateur"} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-[9px] font-bold">{(donor.username || donor.full_name || "?").charAt(0)}</span>}
                </div>
              ))}
            </div>
            <div className="flex h-7 items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2 text-[10px] font-semibold backdrop-blur-xl">
              <Eye size={13} className="text-white/85" />
              <span className="tabular-nums">{liveViewerCount.toLocaleString("fr-FR")}</span>
            </div>
            {isHost && <button type="button" onClick={() => setIsEndLiveConfirmOpen(true)} aria-label="Quitter et terminer le live" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><X size={19} /></button>}
            {!isHost && <button type="button" onClick={() => router.back()} aria-label="Quitter le live" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><X size={19} /></button>}
          </div>
        </div>

        <div className="pointer-events-auto mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[10px] font-semibold text-white/90 backdrop-blur-xl">
          <Crown size={12} className="fill-amber-400 text-amber-300" />
          Top donateurs
          {topDonors.length > 0 && <span className="text-white/55">· {topDonors.length}</span>}
        </div>
        {isModerator && !isHost && <div className="pointer-events-none mt-2 inline-flex items-center gap-1.5 rounded-full border border-violet-300/25 bg-black/40 px-2.5 py-1 text-[9px] font-bold text-violet-100 backdrop-blur-xl"><ShieldCheck size={11} className="text-fuchsia-300" /> Mode modérateur</div>}
        {live.profiles?.country && <span className="ml-2 mt-1 inline-flex rounded-full border border-white/10 bg-black/35 px-2 py-1 text-[10px] text-white/75 backdrop-blur-xl">{getFlag(live.profiles.country)}</span>}
      </header>

      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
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
                className="animate-float-heart"
                style={{
                  filter: `drop-shadow(0 0 8px ${heart.colorStart})`,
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
              </svg>
            </div>
          );
        })}
      </div>

      <section className="pointer-events-none absolute bottom-[76px] left-3 z-30 flex max-h-[30dvh] w-[min(72%,320px)] flex-col justify-end gap-1.5 overflow-y-auto [mask-image:linear-gradient(to_top,black_78%,transparent_100%)] [scrollbar-width:none]">
        {messages.slice(-12).map((message) => (
          <div key={message.id} onTouchStart={() => { if (isModerator || isHost) { commentLongPressRef.current = window.setTimeout(() => setActiveCommentMenuId(message.id), 500); } }} onTouchEnd={() => { if (commentLongPressRef.current !== null) window.clearTimeout(commentLongPressRef.current); commentLongPressRef.current = null; }} onTouchMove={() => { if (commentLongPressRef.current !== null) window.clearTimeout(commentLongPressRef.current); commentLongPressRef.current = null; }} onContextMenu={(event) => { if (isModerator || isHost) { event.preventDefault(); setActiveCommentMenuId(message.id); } }} className="pointer-events-auto flex items-end gap-1.5">
            <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full border border-white/20 bg-zinc-800/90">
              {message.avatar ? <Image src={message.avatar} alt={message.name} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-[8px] font-bold">{message.name.charAt(0)}</span>}
            </div>
            <div className={cn("max-w-full rounded-2xl px-2.5 py-1.5 backdrop-blur-md", message.isGift ? "bg-gradient-to-r from-violet-600/65 to-pink-500/65" : message.isJoin ? "bg-sky-500/25" : "bg-black/35")}>
              <div className="flex items-center gap-1">
                {message.userId ? <Link href={"/profile/" + message.userId + "?returnToLive=" + encodeURIComponent(id)} onClick={() => setActiveCommentMenuId(null)} className="max-w-[130px] truncate text-[11px] font-bold text-fuchsia-200">{message.name}</Link> : <p className={cn("max-w-[130px] truncate text-[11px] font-bold", message.isJoin ? "text-sky-200" : "text-fuchsia-200")}>{message.name}</p>}
                {(message.userId === live.host_id || (message.userId && moderatorIds.includes(message.userId)) || (isModerator && message.userId === currentUser?.id)) && <LiveRoleBadge role={message.userId === live.host_id ? "host" : "moderator"} compact />}
                <button type="button" onClick={() => setActiveCommentMenuId((current) => current === message.id ? null : message.id)} className="rounded-full p-0.5 text-white/70" aria-label={"Options du commentaire de " + message.name}><MoreHorizontal size={12} /></button>
              </div>
              <p className="break-words text-[12px] leading-snug text-white">{message.text}</p>
              {activeCommentMenuId === message.id && (
                <div className="pointer-events-auto absolute left-8 z-[80] mt-1 min-w-[180px] rounded-xl border border-white/15 bg-zinc-950/95 p-1.5 text-white shadow-xl backdrop-blur-xl">
                  <button type="button" onClick={() => handleReplyToComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10">Répondre</button>
                  <button type="button" disabled={commentActionLoading} onClick={() => void handleReportComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-50">Signaler</button>
                  <button type="button" disabled={commentActionLoading || !message.userId || message.userId === currentUser?.id} onClick={() => void handleFollowCommentAuthor(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-50">S’abonner / ne plus suivre</button>
                  {message.userId && <Link href={"/profile/" + message.userId + "?returnToLive=" + encodeURIComponent(id)} onClick={() => setActiveCommentMenuId(null)} className="block rounded-lg px-3 py-2 text-xs hover:bg-white/10">Voir le profil</Link>}
                  <button type="button" onClick={() => handleTranslateComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10">Traduire en français</button>
                  {(isModerator || isHost) && message.userId !== live.host_id && !(message.userId && moderatorIds.includes(message.userId)) && <button type="button" disabled={commentActionLoading} onClick={() => void handleDeleteLiveComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-bold text-red-300 hover:bg-red-500/10 disabled:opacity-50">Supprimer le commentaire</button>}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </section>

      {pendingCommentDeletion && (
        <div className="absolute inset-0 z-[110] flex items-center justify-center bg-black/75 p-5 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="delete-live-comment-title" className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#171020] p-5 shadow-2xl">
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

      {live.product && (
        <div className="pointer-events-auto absolute bottom-[calc(76px+30dvh)] left-3 right-3 z-40">
          <button
            onClick={handleBuyProduct}
            className="flex w-full items-center gap-3 rounded-2xl bg-white/95 p-2.5 text-left text-zinc-900 shadow-xl"
          >
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
              {live.product.image_url ? (
                <Image
                  src={live.product.image_url}
                  alt={live.product.title || "Produit"}
                  fill
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <ShoppingBag className="m-auto mt-4 text-zinc-400" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-bold text-pink-600">
                Produit épinglé
              </p>

              <p className="truncate text-xs font-bold">
                {live.product.title}
              </p>

              <p className="text-sm font-extrabold text-purple-700">
                {Number(live.product.price || 0).toLocaleString("fr-FR")} FCFA
              </p>
            </div>

            <span className="flex shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 px-3 py-2 text-xs font-bold text-white">
              <ShoppingBag size={14} />
              Acheter
            </span>
          </button>
        </div>
      )}

      {isHost ? (
        <div className="pointer-events-auto absolute bottom-0 left-0 right-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-3">
          <div className="mx-auto flex w-full max-w-2xl items-center gap-2">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 backdrop-blur-xl">
              <Smile size={17} className="shrink-0 text-white/75" />
              <input value={chatMessage} onChange={(e) => setChatMessage(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void handleSendMessage(); }} placeholder="Ajouter un commentaire…" aria-label="Écrire un commentaire" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/65" />
              <button type="button" onClick={() => void handleSendMessage()} aria-label="Envoyer le commentaire" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"><Send size={15} /></button>
            </div>
            <button type="button" onClick={() => setIsGiftPanelOpen(true)} aria-label="Cadeaux" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-violet-600 to-pink-500 text-white"><Gift size={20} /></button>
            <button type="button" onClick={handleShare} aria-label="Partager le live" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white backdrop-blur-xl"><Share2 size={19} /></button>
            <button type="button" onClick={() => setIsMoreOpen(true)} aria-label="Plus d’options" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white backdrop-blur-xl"><MoreHorizontal size={21} /></button>
          </div>
        </div>
      ) : (
        <>
          <div className="pointer-events-auto absolute bottom-0 left-0 right-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2">
            <div className="mx-auto flex w-full max-w-2xl items-center gap-2">
              <div className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 backdrop-blur-xl">
                <Smile size={16} className="shrink-0 text-white/75" />
                <input value={chatMessage} onChange={(e) => setChatMessage(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void handleSendMessage(); }} placeholder="Ajouter un commentaire…" aria-label="Écrire un commentaire" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/65" />
                <button type="button" onClick={() => void handleSendMessage()} aria-label="Envoyer le commentaire" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"><Send size={15} /></button>
              </div>
              <button type="button" onClick={() => setIsGiftPanelOpen(true)} aria-label="Cadeaux" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-violet-600 via-fuchsia-500 to-sky-500 text-white"><Gift size={20} /></button>
              {!isHost && <button type="button" onClick={() => void handleQuickLike()} aria-label="J’aime" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-pink-400 backdrop-blur-xl"><Heart size={20} className="fill-pink-500" /><span className="absolute -top-1 -right-1 rounded-full bg-black/80 px-1 text-[8px] font-bold text-white">{likeCount.toLocaleString("fr-FR")}</span></button>}
              <button type="button" onClick={handleShare} aria-label="Partager le live" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><Share2 size={19} /></button>
              <button type="button" onClick={() => setIsMoreOpen(true)} aria-label="Plus d’options" className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><MoreHorizontal size={21} />{isModerator && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-gradient-to-r from-violet-500 to-pink-500" />}</button>
            </div>
          </div>
        </>
      )}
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
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-violet-600/35 to-pink-500/35 text-fuchsia-200"><UserPlus size={19}/></span>
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-white">{guestRequestSent ? "Demande envoyée" : "Demander à rejoindre"}</span><span className="mt-0.5 block text-[10px] text-white/45">{guestRequestLoading ? "Envoi de la demande…" : "Rejoindre le direct en tant qu’invité"}</span></span><span className="text-xs text-white/50">›</span>
            </button>
            <button type="button" onClick={handleShare} className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Share2 size={18}/></span><span className="text-xs font-bold text-white">Partager le live</span></button>
          </section>
        </div>
      )}
      {(isHost || isModerator) && isMoreOpen && (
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
                  {isHost && <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-match")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3"><BoxingGloves /><span className="text-[11px]">Match</span></button>}
                  <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-guest-requests")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <ClipboardList size={22} /><span className="text-[11px]">Demandes</span>
                  </button>
                  {isHost && (
                    <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-moderators")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                      <ShieldCheck size={22} /><span className="text-[11px]">Modérateurs</span>
                    </button>
                  )}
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
              <button type="button" disabled={liveProductSaving} onClick={() => void handlePinLiveProduct(null)} className="mb-3 w-full rounded-xl border border-pink-400/40 bg-pink-500/10 px-4 py-3 text-left text-sm font-semibold text-pink-200 disabled:opacity-50">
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
                <button type="button" onClick={() => router.push("/seller")} className="mt-4 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 px-5 py-2.5 text-xs font-bold">Ouvrir ma boutique</button>
              </div>
            ) : (
              <div className="space-y-2">
                {liveSellerProducts.map((product) => {
                  const isPinned = live.product?.id === product.id;
                  const image = Array.isArray(product.images) ? product.images.find((item: any) => typeof item === "string" ? item.trim() : typeof item?.url === "string" && item.url.trim()) : null;
                  const imageUrl = typeof image === "string" ? image : image?.url || null;
                  return (
                    <button key={product.id} type="button" disabled={liveProductSaving} onClick={() => void handlePinLiveProduct(product)} className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left disabled:opacity-50", isPinned ? "border-purple-300 bg-purple-500/20" : "border-white/10 bg-white/5")}>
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

      <Soundboard
        isOpen={isHost && isSoundboardOpen}
        onClose={() => setIsSoundboardOpen(false)}
        liveId={live.id}
        canUseSoundboard={isHost}
      />
    </main>
  );
}