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

interface GiftAnimationItem {
  id: string;
  icon: string;
  name: string;
  senderName: string;
  quantity: number;
}

export default function LiveRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;

  const supabase = useMemo(() => createClient(), []);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatChannelRef = useRef<RealtimeChannel | null>(null);
  const giftChannelRef = useRef<RealtimeChannel | null>(null);

  const [live, setLive] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [liveErrorMessage, setLiveErrorMessage] = useState("");

  const [isHost, setIsHost] = useState(false);
  const [isModerator, setIsModerator] = useState(false);
  const [moderatorIds, setModeratorIds] = useState<string[]>([]);
  const [moderatorRoleLoading, setModeratorRoleLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);

  const [userName, setUserName] = useState("Viewer");
  const [userAvatar, setUserAvatar] = useState<string | null>(null);

  const [chatMessage, setChatMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeCommentMenuId, setActiveCommentMenuId] = useState<string | null>(null);
  const [commentActionLoading, setCommentActionLoading] = useState(false);
  const [topDonors, setTopDonors] = useState<any[]>([]);

  const [hearts, setHearts] = useState<HeartParticle[]>([]);
  const [likeCount, setLikeCount] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);

  const [isGiftPanelOpen, setIsGiftPanelOpen] = useState(false);
  const [isSoundboardOpen, setIsSoundboardOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isLiveProductsOpen, setIsLiveProductsOpen] = useState(false);
  const [liveSellerProducts, setLiveSellerProducts] = useState<any[]>([]);
  const [liveProductsLoading, setLiveProductsLoading] = useState(false);
  const [liveProductSaving, setLiveProductSaving] = useState(false);

  const [giftQueue, setGiftQueue] = useState<GiftAnimationItem[]>([]);
  const [mediaControls, setMediaControls] =
    useState<LiveMediaControls | null>(null);

  const [liveViewerCount, setLiveViewerCount] = useState(0);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [guestRequestLoading, setGuestRequestLoading] = useState(false);
  const [guestRequestSent, setGuestRequestSent] = useState(false);

  const activeGiftAnimation = giftQueue[0] ?? null;

  const hostName =
    live?.profiles?.full_name ||
    live?.profiles?.username ||
    "Hôte";

  // Le mode est transmis par create_live_session(p_mode).
  // Le Live simple ne doit pas afficher les outils commerciaux ni Match.
  const isSellerLive =
    live?.mode === "vendeur" || live?.live_mode === "vendeur";

  const finishGiftAnimation = useCallback(() => {
    setGiftQueue((previous) => previous.slice(1));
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

      const donorMap = new Map(
        (donors || []).map((donor) => [donor.id, donor])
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
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      colorStart: gradient.start,
      colorEnd: gradient.end,
    };

    setHearts((previous) => [...previous, heart]);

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

    window.setTimeout(() => {
      setHearts((previous) =>
        previous.filter((item) => item.id !== heart.id)
      );
    }, 2200);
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
          .select("id, username, full_name, avatar_url, country, is_verified")
          .eq("id", liveData.host_id)
          .maybeSingle();

        if (cancelled) return;

        setLive({ ...liveData, profiles: hostProfile });
        setIsHost(user?.id === liveData.host_id);
        setLikeCount(Number(liveData.like_count || 0));

        if (user) {
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("username, full_name, avatar_url")
            .eq("id", user.id)
            .maybeSingle();

          if (cancelled) return;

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
      .on("broadcast", { event: "message" }, ({ payload }) => {
        const message = payload as ChatMessage;

        if (!message?.id) return;

        setMessages((previous) =>
          previous.some((item) => item.id === message.id)
            ? previous
            : [...previous, message]
        );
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

    return () => {
      chatChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, userName, userAvatar]);

  // CADEAUX EN TEMPS RÉEL
  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`live-gifts-${id}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "gift" }, ({ payload }) => {
        const gift = payload as GiftAnimationItem;

        if (!gift?.id || !gift?.icon || !gift?.name) return;

        setGiftQueue((previous) => [...previous, gift]);
      })
      .subscribe();

    giftChannelRef.current = channel;

    return () => {
      giftChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [id, supabase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ENVOYER UN MESSAGE
  const handleSendMessage = async () => {
    const text = chatMessage.trim();

    if (!text) return;

    const message: ChatMessage = {
      id: `${Date.now()}-${Math.random()}`,
      name: userName,
      text,
      avatar: userAvatar,
      userId: currentUser?.id,
    };

    setMessages((previous) => [...previous, message]);
    setChatMessage("");

    await chatChannelRef.current?.send({
      type: "broadcast",
      event: "message",
      payload: message,
    });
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

    try {
      const { data: giftResult, error: giftError } =
        await supabase.rpc("send_live_gift", {
          p_live_id: live.id,
          p_gift_id: gift.id,
          p_quantity: safeQuantity,
          p_recipient_id: recipientId ?? null,
        });

      if (giftError) throw giftError;

      const newBalance = Number(
        giftResult?.coins_balance ??
          walletBalance - totalPrice
      );

      setWalletBalance(newBalance);

      const animation: GiftAnimationItem = {
        id: `${Date.now()}-${Math.random()}`,
        icon: gift.icon,
        name: gift.name,
        senderName: userName,
        quantity: safeQuantity,
      };

      setGiftQueue((previous) => [...previous, animation]);

      await giftChannelRef.current?.send({
        type: "broadcast",
        event: "gift",
        payload: animation,
      });

      const giftMessage: ChatMessage = {
        id: animation.id,
        name: userName,
        text: `a envoyé ${
          safeQuantity > 1 ? `${safeQuantity} × ` : ""
        }${gift.icon} ${gift.name} !`,
        avatar: userAvatar,
        isGift: true,
        userId: currentUser?.id,
      };

      setMessages((previous) => [...previous, giftMessage]);

      await chatChannelRef.current?.send({
        type: "broadcast",
        event: "message",
        payload: giftMessage,
      });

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
      const { data, error } = await supabase
        .from("products")
        .select("id,title,price,currency,stock,images")
        .eq("seller_id", currentUser.id)
        .eq("status", "active")
        .gt("stock", 0)
        .order("created_at", { ascending: false });
      if (error) throw error;
      setLiveSellerProducts(data || []);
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

    if (!window.confirm("Veux-tu vraiment terminer ce live ?")) {
      return;
    }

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

      {activeGiftAnimation && (
        <GiftAnimation
          key={activeGiftAnimation.id}
          gift={activeGiftAnimation}
          onComplete={finishGiftAnimation}
        />
      )}

      <header className="pointer-events-none absolute left-0 right-0 top-0 z-30 px-4 pt-[max(env(safe-area-inset-top),14px)]">
        <div className="flex items-center justify-between">
          <Image
            src="/brand/moshi-logo.jpg"
            alt="Moshi"
            width={105}
            height={34}
            className="h-8 w-auto object-contain"
            priority
          />

          <div className="pointer-events-auto flex items-center gap-2">
            {isHost && (
              <button
                onClick={handleEndLive}
                className="flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold shadow-lg"
              >
                <span className="h-3 w-3 rounded-sm bg-white" />
                Terminer
              </button>
            )}
          </div>
        </div>

        <div className="pointer-events-auto mt-3 grid grid-cols-[1.25fr_1fr_auto] items-center gap-2">
          <div className="flex min-w-0 items-center gap-2 rounded-full bg-black/35 p-1.5 backdrop-blur-md">
            <Link
              href={`/profile/${live.host_id}?returnToLive=${live.id}`}
              className="flex min-w-0 flex-1 items-center gap-2"
              aria-label={`Voir le profil de ${hostName}`}
            >
              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border-2 border-white/80 bg-zinc-800">
                {live.profiles?.avatar_url ? (
                  <Image
                    src={live.profiles.avatar_url}
                    alt={hostName}
                    fill
                    className="object-cover"
                    unoptimized
                  />
                ) : (
                  <div className="flex h-full items-center justify-center font-bold">
                    {hostName.charAt(0)}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <p className="truncate text-xs font-bold">
                    {hostName}
                  </p>

                  {live.profiles?.is_verified && (
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-[9px] font-bold">
                      ✓
                    </span>
                  )}

                  {/* 2. Remplacer les badges affichés à côté du nom de l'hôte */}
                  <LiveRoleBadge role="host" compact />
                </div>

                <p className="truncate text-[10px] text-white/75">
                  {likeCount.toLocaleString("fr-FR")} J'aime
                </p>
              </div>
            </Link>

            {!isHost && (
              <button
                onClick={handleFollow}
                disabled={followLoading}
                className="shrink-0 rounded-full bg-gradient-to-r from-pink-500 to-purple-600 px-2.5 py-2 text-[10px] font-bold disabled:opacity-50"
              >
                {followLoading
                  ? "..."
                  : isFollowing
                  ? "Suivi ✓"
                  : "+ Suivre"}
              </button>
            )}
          </div>

          <div className="flex min-w-0 flex-col items-center">
            <p className="mb-1 whitespace-nowrap text-[9px] font-semibold text-white">
              👑 Top donateurs
            </p>

            <div className="flex -space-x-2">
              {topDonors.slice(0, 3).map((donor, index) => (
                <div
                  key={donor.id}
                  className="relative h-8 w-8 overflow-visible rounded-full border-2 border-white bg-zinc-800"
                >
                  {donor.avatar_url ? (
                    <Image
                      src={donor.avatar_url}
                      alt={donor.username || "Donateur"}
                      fill
                      className="rounded-full object-cover"
                      unoptimized
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs">
                      {donor.username?.charAt(0) || "?"}
                    </div>
                  )}

                  {index === 0 && (
                    <Crown
                      size={12}
                      className="absolute -top-2 left-1/2 -translate-x-1/2 fill-yellow-400 text-yellow-400"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-black/35 px-2.5 py-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Eye size={14} />
              <span className="tabular-nums">
                {liveViewerCount.toLocaleString("fr-FR")}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Heart
                size={14}
                className="fill-pink-500 text-pink-500"
              />
              {likeCount.toLocaleString("fr-FR")}
            </div>
          </div>
        </div>

        {live.profiles?.country && (
          <p className="ml-3 mt-1 text-[10px] text-white/70">
            {getFlag(live.profiles.country)}
          </p>
        )}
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

      <section className="pointer-events-none absolute bottom-[190px] left-4 z-30 flex max-h-[23vh] w-[76%] flex-col justify-end gap-2 overflow-visible">
        {messages.slice(-5).map((message) => (
          <div key={message.id} className="pointer-events-auto flex items-center gap-2">
            <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/30 bg-zinc-700">
              {message.avatar ? (
                <Image
                  src={message.avatar}
                  alt={message.name}
                  fill
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <div className="flex h-full items-center justify-center text-[10px] font-bold">
                  {message.name.charAt(0)}
                </div>
              )}
            </div>

            <div
              className={cn(
                "relative max-w-full rounded-2xl px-3 py-1.5 backdrop-blur-md",
                message.isGift
                  ? "bg-gradient-to-r from-pink-500/80 to-purple-500/80"
                  : message.isJoin
                  ? "bg-purple-500/50"
                  : "bg-black/30"
              )}
            >
              <div className="flex items-center gap-2">
                {message.userId ? (
                  <Link href={"/profile/" + message.userId + "?returnToLive=" + encodeURIComponent(id)} onClick={() => setActiveCommentMenuId(null)} className="text-[10px] font-bold hover:underline">{message.name}</Link>
                ) : <p className="text-[10px] font-bold">{message.name}</p>}
                {(message.userId === live.host_id || (message.userId && moderatorIds.includes(message.userId))) && (
                  <LiveRoleBadge role={message.userId === live.host_id ? "host" : "moderator"} compact />
                )}
                <button type="button" onClick={() => setActiveCommentMenuId((current) => current === message.id ? null : message.id)} className="rounded-full p-0.5 text-white/80 hover:bg-white/10" aria-label={"Options du commentaire de " + message.name}><MoreHorizontal size={14} /></button>
              </div>
              <p className="break-words text-xs">{message.text}</p>
              {activeCommentMenuId === message.id && (
                <div className="pointer-events-auto absolute left-0 top-full z-[80] mt-1 min-w-[180px] rounded-xl border border-white/15 bg-zinc-950/95 p-1.5 text-white shadow-2xl backdrop-blur-xl">
                  <button type="button" onClick={() => handleReplyToComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10">Répondre</button>
                  <button type="button" disabled={commentActionLoading} onClick={() => void handleReportComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-50">Signaler</button>
                  <button type="button" disabled={commentActionLoading || !message.userId || message.userId === currentUser?.id} onClick={() => void handleFollowCommentAuthor(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10 disabled:opacity-50">S’abonner / ne plus suivre</button>
                  {message.userId && <Link href={"/profile/" + message.userId + "?returnToLive=" + encodeURIComponent(id)} onClick={() => setActiveCommentMenuId(null)} className="block rounded-lg px-3 py-2 text-xs hover:bg-white/10">Voir le profil</Link>}
                  <button type="button" onClick={() => handleTranslateComment(message)} className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-white/10">Traduire en français</button>
                </div>
              )}
            </div>
          </div>
        ))}

        <div ref={chatEndRef} />
      </section>

      {live.product && (
        <div className="pointer-events-auto absolute bottom-[145px] left-4 right-4 z-40">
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

      {/* Barre de commentaire basse, séparée des actions rapides comme sur TikTok. */}
      <div
        className={cn(
          "pointer-events-auto absolute left-3 right-[76px] z-40 flex items-center",
          live.product ? "bottom-[78px]" : "bottom-[100px]"
        )}
      >
        <div className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-3 backdrop-blur-xl">
          <Smile size={16} className="shrink-0 text-white/75" />
          <input
            value={chatMessage}
            onChange={(e) => setChatMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleSendMessage();
            }}
            placeholder="Ajouter un commentaire..."
            aria-label="Écrire un commentaire"
            className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/65"
          />
          <button
            onClick={() => void handleSendMessage()}
            aria-label="Envoyer le commentaire"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/90"
          >
            <Send size={16} />
          </button>
        </div>
      </div>

      {/* Rail vertical d'interactions rapides : cadeaux toujours accessibles. */}
      <aside className={cn("pointer-events-auto absolute right-3 z-40 flex flex-col items-center gap-4", live.product ? "bottom-[250px]" : "bottom-[190px]")}>
        <button
          type="button"
          onClick={() => setIsGiftPanelOpen(true)}
          className="flex flex-col items-center gap-1 text-white drop-shadow-lg"
          aria-label="Envoyer un cadeau"
          title="Cadeaux"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-gradient-to-br from-pink-500 to-purple-600 shadow-xl">
            <Gift size={23} />
          </span>
          <span className="text-[10px] font-bold">Cadeaux</span>
        </button>

        <button
          type="button"
          onClick={() => void handleQuickLike()}
          className="flex flex-col items-center gap-1 text-white drop-shadow-lg"
          aria-label="Aimer le live"
          title="J'aime"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur">
            <Heart size={22} className="fill-pink-500 text-pink-500" />
          </span>
          <span className="text-[10px] font-bold">{likeCount.toLocaleString("fr-FR")}</span>
        </button>

        {!isHost && !isModerator && (
          <button
            type="button"
            onClick={() => void handleRequestToJoin()}
            disabled={guestRequestLoading || guestRequestSent}
            className="flex flex-col items-center gap-1 text-white disabled:opacity-60"
            aria-label="Demander à rejoindre le live"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur">
              <UserPlus size={21} />
            </span>
            <span className="text-[10px] font-bold">
              {guestRequestLoading ? "Envoi…" : guestRequestSent ? "Envoyée" : "Rejoindre"}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={handleShare}
          className="flex flex-col items-center gap-1 text-white drop-shadow-lg"
          aria-label="Partager le live"
          title="Partager"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur">
            <Share2 size={20} />
          </span>
          <span className="text-[10px] font-bold">Partager</span>
        </button>
      </aside>

      {isHost && (
        <nav className="absolute bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-zinc-950/75 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2.5 backdrop-blur-xl">
          <div className="mx-auto flex max-w-md items-center justify-around gap-3">
            <button
              type="button"
              onClick={() => void openLiveProducts()}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                <Package size={19} />
              </span>
              <span className="text-[10px] font-semibold">Produits</span>
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("moshi-open-guests"))}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                <Users size={19} />
              </span>
              <span className="text-[10px] font-semibold">Invités</span>
            </button>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("moshi-open-match"))}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white"
              aria-label="Ouvrir Match Live"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
                <BoxingGloves />
              </span>
              <span className="text-[10px] font-semibold">Match</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMoreOpen(true)}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white"
              aria-label="Plus d'options"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                <MoreHorizontal size={20} />
              </span>
              <span className="text-[10px] font-semibold">Plus</span>
            </button>
          </div>
      {isHost && (
        isSellerLive ? (
          <nav className="absolute bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-zinc-950/75 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2.5 backdrop-blur-xl">
            <div className="mx-auto flex max-w-md items-center justify-around gap-3">
              <button type="button" onClick={() => void openLiveProducts()} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><Package size={19} /></span>
                <span className="text-[10px] font-semibold">Produits</span>
              </button>
              <button type="button" onClick={() => window.dispatchEvent(new Event("moshi-open-guests"))} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><Users size={19} /></span>
                <span className="text-[10px] font-semibold">Invités</span>
              </button>
              <button type="button" onClick={() => window.dispatchEvent(new Event("moshi-open-match"))} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white" aria-label="Ouvrir Match Live">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><BoxingGloves /></span>
                <span className="text-[10px] font-semibold">Match</span>
              </button>
              <button type="button" onClick={() => setIsMoreOpen(true)} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white" aria-label="Plus d'options">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><MoreHorizontal size={20} /></span>
                <span className="text-[10px] font-semibold">Plus</span>
              </button>
            </div>
          </nav>
        ) : (
          <nav className="absolute bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-black/65 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-2.5 backdrop-blur-xl">
            <div className="mx-auto flex max-w-sm items-center justify-around gap-4">
              <button type="button" disabled={!mediaControls} onClick={() => void mediaControls?.toggleMicrophone()} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white disabled:opacity-40">
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-full", mediaControls?.microphoneEnabled ? "bg-white/15" : "bg-rose-500/30 text-rose-200")}>
                  {mediaControls?.microphoneEnabled ? <Mic size={20} /> : <MicOff size={20} />}
                </span>
                <span className="text-[10px] font-semibold">{mediaControls?.microphoneEnabled ? "Micro" : "Muet"}</span>
              </button>
              <button type="button" disabled={!mediaControls} onClick={() => void mediaControls?.toggleCamera()} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white disabled:opacity-40">
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-full", mediaControls?.cameraEnabled ? "bg-white/15" : "bg-rose-500/30 text-rose-200")}>
                  {mediaControls?.cameraEnabled ? <Camera size={20} /> : <CameraOff size={20} />}
                </span>
                <span className="text-[10px] font-semibold">Caméra</span>
              </button>
              <button type="button" onClick={() => window.dispatchEvent(new Event("moshi-open-guests"))} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><Users size={20} /></span>
                <span className="text-[10px] font-semibold">Invités</span>
              </button>
              <button type="button" onClick={() => setIsMoreOpen(true)} className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1 text-white" aria-label="Plus d'options">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><MoreHorizontal size={20} /></span>
                <span className="text-[10px] font-semibold">Plus</span>
              </button>
            </div>
          </nav>
        )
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
                  <button type="button" onClick={() => { setIsMoreOpen(false); window.dispatchEvent(new Event("moshi-open-invite")); }} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3">
                    <UserPlus size={22} /><span className="text-[11px]">Inviter</span>
                  </button>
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