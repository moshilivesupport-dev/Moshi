
"use client";

import LiveMatchChat from "@/components/live/LiveMatchChat";
import GiftPanel from "@/components/live/GiftPanel";
import GiftAnimation from "@/components/live/GiftAnimation";
import MatchBoosterPanel, { type MatchBoosterId } from "@/components/live/MatchBoosterPanel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import {
  LiveKitRoom,
  VideoTrack,
  useTracks,
} from "@livekit/components-react";
import type { TrackReference } from "@livekit/components-react";
import { Track } from "livekit-client";
import {
  X,
  Eye,
  Trophy,
  Crown,
  VideoOff,
  Loader2,
  Clock3,
  Users,
  Heart,
  Share2,
} from "lucide-react";

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type Live = {
  id: string;
  host_id: string;
  opponent_id: string | null;
  title: string | null;
  status: string;
  viewer_count: number | null;
  team_a_score: number | null;
  team_b_score: number | null;
  match_status: string | null;
  match_started_at: string | null;
  match_ends_at: string | null;
  match_duration_seconds: number | null;
};

type Donor = {
  id: string;
  sender_id: string;
  total_price: number;
  profile?: Profile | null;
};

type MatchGiftAnimationConfig = {
  combo_window_ms: number;
  max_pending_animations: number;
  max_visible_banners: number;
  max_visible_overlays: number;
  max_visible_fullscreen: number;
};

const DEFAULT_MATCH_GIFT_CONFIG: MatchGiftAnimationConfig = { combo_window_ms: 5000, max_pending_animations: 10, max_visible_banners: 3, max_visible_overlays: 1, max_visible_fullscreen: 1 };

type MatchGiftAnimation = {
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
};

type TokenResponse = {
  token: string;
  roomName: string;
  livekitUrl: string;
  error?: string;
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value);
}

function formatTime(value: number) {
  const seconds = Math.max(0, value);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function MatchVideo({
  liveId,
  label,
}: {
  liveId: string;
  label: string;
}) {
  const [token, setToken] = useState<TokenResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function connect() {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({
          room: `live-${liveId}`,
          name: "Spectateur Match",
          viewer: "1",
        });

        const response = await fetch(
          `/api/livekit/token?${params.toString()}`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = (await response.json()) as TokenResponse;

        if (!response.ok) {
          throw new Error(data.error || "Flux indisponible.");
        }

        if (!data.token || !data.livekitUrl) {
          throw new Error("Réponse LiveKit incomplète.");
        }

        if (!controller.signal.aborted) {
          setToken(data);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;

        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Connexion impossible."
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void connect();

    return () => controller.abort();
  }, [liveId]);

  if (loading) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-zinc-950 text-white">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (error || !token) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950 px-3 text-center text-white">
        <VideoOff className="h-8 w-8 text-white/50" />
        <p className="text-xs font-semibold">{label}</p>
        <p className="text-[10px] text-white/50">
          {error || "Flux vidéo indisponible"}
        </p>
      </div>
    );
  }

  return (
    <LiveKitRoom
      key={`${token.roomName}-${token.token}`}
      serverUrl={token.livekitUrl}
      token={token.token}
      connect
      video={false}
      audio={false}
      options={{
        adaptiveStream: true,
        dynacast: true,
      }}
      className="absolute inset-0 h-full w-full bg-black"
    >
      <MatchVideoTrack />
    </LiveKitRoom>
  );
}

function MatchVideoTrack() {
  const tracks = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: false }],
    { onlySubscribed: true }
  );

  const camera = tracks.find(
    (item): item is TrackReference => item.publication !== undefined
  );

  if (!camera) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-zinc-950 text-white">
        <div className="text-center">
          <VideoOff className="mx-auto mb-2 h-8 w-8 text-white/40" />
          <p className="text-xs text-white/60">
            En attente de la caméra...
          </p>
        </div>
      </div>
    );
  }

  return (
    <VideoTrack
      trackRef={camera}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

function DonorRanking({
  title,
  donors,
  loading,
  color,
}: {
  title: string;
  donors: Donor[];
  loading: boolean;
  color: "pink" | "blue";
}) {
  const accent = color === "pink" ? "text-fuchsia-200" : "text-sky-200";
  const border = color === "pink" ? "border-fuchsia-300/25" : "border-sky-300/25";
  return (
    <div className="min-w-0 flex-1 px-2 py-1.5">
      <p className={`mb-1 truncate text-[9px] font-extrabold uppercase tracking-[0.1em] ${accent}`}>{title}</p>
      <div className="flex items-start gap-3">
        {loading ? <Loader2 className="h-4 w-4 animate-spin text-white/50" /> : [0,1,2].map((index) => {
          const donor = donors[index];
          const name = donor?.profile?.full_name || donor?.profile?.username || "Donateur";
          return (
            <div key={index} className="flex min-w-0 flex-1 flex-col items-center">
              <div className="relative h-8 w-8">
                <div className={`absolute inset-0 overflow-hidden rounded-full border ${border} ${donor ? "bg-white/10" : "bg-white/[0.04]"}`}>
                  {donor?.profile?.avatar_url ? <Image src={donor.profile.avatar_url} alt={name} fill unoptimized className="object-cover" /> : <span className="flex h-full items-center justify-center text-[10px] text-white/45">{donor ? name.charAt(0).toUpperCase() : "—"}</span>}
                </div>
                <span className="absolute -bottom-1 -right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-amber-200/70 bg-[#5a3b17] text-[9px] font-black text-amber-100 shadow">{index + 1}</span>
              </div>
              <span className="mt-0.5 max-w-full truncate text-[8px] text-white/65">{donor ? formatNumber(donor.total_price) : "—"}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BoosterIndicator({ booster, fading }: { booster: MatchBoosterId; fading?: boolean }) {
  const icon = booster === "glove" ? "🥊" : booster === "mist" ? "🌫️" : "⏱️";
  const seconds = booster === "glove" ? 20 : booster === "mist" ? 15 : 3;
  return (
    <div className={`absolute bottom-16 left-2 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/65 text-sm shadow-lg backdrop-blur ${fading?"opacity-0":"opacity-100"} transition-opacity duration-300`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2" />
        <circle cx="18" cy="18" r="15" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray="94.25" strokeDashoffset="0" style={{animation:`boosterRing ${seconds}s linear forwards`}} />
      </svg>
      <span>{icon}</span>
    </div>
  );
}

export default function LiveMatchPage() {
  const params = useParams();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const id = String(params.id || "");

  const [live, setLive] = useState<Live | null>(null);
  const [host, setHost] = useState<Profile | null>(null);
  const [opponent, setOpponent] = useState<Profile | null>(null);
  const [opponentLiveId, setOpponentLiveId] = useState("");
  const [opponentWasConnected, setOpponentWasConnected] = useState(false);
  const [donorsA, setDonorsA] = useState<Donor[]>([]);
  const [donorsB, setDonorsB] = useState<Donor[]>([]);
  const [remaining, setRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [donorsLoading, setDonorsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [giftBannerQueue, setGiftBannerQueue] = useState<MatchGiftAnimation[]>([]);
  const [giftPremiumQueue, setGiftPremiumQueue] = useState<MatchGiftAnimation[]>([]);
  const [giftEliteQueue, setGiftEliteQueue] = useState<MatchGiftAnimation[]>([]);
  const [giftAnimationConfig, setGiftAnimationConfig] = useState<MatchGiftAnimationConfig>(DEFAULT_MATCH_GIFT_CONFIG);
  const giftAnimationConfigRef = useRef<MatchGiftAnimationConfig>(DEFAULT_MATCH_GIFT_CONFIG);
  const giftQueueCountRef = useRef(0);
  const activeBannerIdsRef = useRef(new Set<string>());
  const recentBannerCombosRef = useRef(new Map<string, { id: string; quantity: number; updatedAt: number }>());
  const activePremiumGift = giftAnimationConfig?.max_visible_overlays ? giftPremiumQueue[0] ?? null : null;
  const activeEliteGift = giftAnimationConfig?.max_visible_fullscreen ? giftEliteQueue[0] ?? null : null;
  const visibleGiftBanners = giftBannerQueue.slice(0, giftAnimationConfig?.max_visible_banners ?? 0);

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

  const [isGiftPanelOpen, setIsGiftPanelOpen] = useState(false);
  const [isRankingOpen, setIsRankingOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isBoosterOpen, setIsBoosterOpen] = useState(false);
  const [boosterTarget, setBoosterTarget] = useState<"a" | "b">("a");
  const [activeBoosters, setActiveBoosters] = useState<Partial<Record<"a" | "b", MatchBoosterId>>>({});
  const [boosterFading, setBoosterFading] = useState<Partial<Record<"a" | "b", boolean>>>({});
  const [boosterAnnouncement, setBoosterAnnouncement] = useState<{ target: "a" | "b"; booster: MatchBoosterId } | null>(null);
  const [timeBonusPulse, setTimeBonusPulse] = useState(false);
  const [previewPlayerCount, setPreviewPlayerCount] = useState<2 | 3 | 4>(2);
  const boosterTimers = useRef<Partial<Record<"a" | "b", number>>>({});
  const pendingGiftRequestRef = useRef<{ signature: string; requestId: string } | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [scorePulse, setScorePulse] = useState({ a: 0, b: 0 });
  const previousScores = useRef<{ a: number | null; b: number | null }>({ a: null, b: null });
  const countdownStarted = useMemo(() => ({ current: false }), []);

  useEffect(() => {
    let cancelled = false;
    async function loadViewerWallet() {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      setCurrentUserId(user?.id ?? null);
      if (!user) { setWalletBalance(0); return; }
      const { data: wallet } = await supabase
        .from("wallets")
        .select("coins_balance")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!cancelled) setWalletBalance(Number(wallet?.coins_balance || 0));
    }
    void loadViewerWallet();
    return () => { cancelled = true; };
  }, [supabase]);

  useEffect(() => {
    if (opponentLiveId) setOpponentWasConnected(true);
  }, [opponentLiveId]);

  const handleMatchGift = async (
    gift: { id: string; price: number },
    quantity = 1,
    recipientId?: string
  ) => {
    if (!currentUserId) {
      router.push("/auth/login");
      throw new Error("Connecte-toi pour envoyer un cadeau.");
    }
    const safeQuantity = Math.max(1, Math.min(999, Math.floor(Number(quantity) || 1)));
    const total = Number(gift.price) * safeQuantity;
    if (!Number.isFinite(total) || total <= 0 || total > walletBalance) {
      throw new Error("Solde insuffisant ou cadeau invalide.");
    }
    const requestSignature = JSON.stringify([id, gift.id, safeQuantity, recipientId ?? null]);
    if (pendingGiftRequestRef.current?.signature !== requestSignature) {
      pendingGiftRequestRef.current = { signature: requestSignature, requestId: crypto.randomUUID() };
    }
    const requestId = pendingGiftRequestRef.current.requestId;
    const { data, error } = await supabase.rpc("send_live_gift", {
      p_live_id: id,
      p_gift_id: gift.id,
      p_quantity: safeQuantity,
      p_recipient_id: recipientId ?? null,
      p_request_id: requestId,
    });
    if (error) throw error;
    setWalletBalance(Number(data?.coins_balance ?? walletBalance - total));
    pendingGiftRequestRef.current = null;
    await loadDonors();
  };

  const activateBoosterPreview = (booster: MatchBoosterId, target: "a" | "b") => {
    const targetName = target === "a"
      ? host?.full_name || host?.username || "Streamer 1"
      : opponent?.full_name || opponent?.username || "Streamer 2";
    const duration = booster === "glove" ? 20000 : booster === "mist" ? 15000 : 2500;
  
    if (boosterTimers.current[target]) window.clearTimeout(boosterTimers.current[target]);
    setBoosterFading((current) => ({ ...current, [target]: false }));
    setActiveBoosters((current) => ({ ...current, [target]: booster }));
    setBoosterAnnouncement({ target, booster });
    window.setTimeout(() => setBoosterAnnouncement((current) => current?.target === target && current.booster === booster ? null : current), 2000);
    if (booster === "time") {
      setTimeBonusPulse(true);
      window.setTimeout(() => setTimeBonusPulse(false), 1500);
    }
    boosterTimers.current[target] = window.setTimeout(() => {
      setBoosterFading((current) => ({ ...current, [target]: true }));
      window.setTimeout(() => {
        setActiveBoosters((current) => current[target] === booster ? { ...current, [target]: undefined } : current);
        setBoosterFading((current) => ({ ...current, [target]: false }));
      }, 300);
    }, duration);

  };

  const handleMatchLike = async () => {
    if (!currentUserId) { router.push("/auth/login"); return; }
    const { error } = await supabase.rpc("increment_live_like", { p_live_id: id });
    if (error) console.error("J'aime du match :", error);
  };

  const handleMatchShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "Moshi Match Live", url });
      else { await navigator.clipboard.writeText(url); alert("Lien du match copié."); }
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") console.error("Partage du match :", error);
    }
  };

  const loadDonors = useCallback(async () => {
    if (!id) return;

    setDonorsLoading(true);

    try {
      const { data: match, error: matchError } = await supabase
        .from("lives")
        .select("host_id,opponent_id")
        .eq("id", id)
        .maybeSingle();

      if (matchError) throw matchError;

      if (!match?.host_id || !match?.opponent_id) {
        setDonorsA([]);
        setDonorsB([]);
        return;
      }

      const { data: gifts, error: giftsError } = await supabase
        .from("live_gifts")
        .select("id,sender_id,recipient_id,total_price")
        .eq("live_id", id)
        .order("created_at", { ascending: false })
        .limit(500);

      if (giftsError) throw giftsError;

      const totalsA = new Map<string, number>();
      const totalsB = new Map<string, number>();

      (gifts || []).forEach((gift) => {
        const senderId = gift.sender_id;
        const amount = Number(gift.total_price || 0);

        if (!senderId || amount <= 0) return;

        if (gift.recipient_id === match.host_id) {
          totalsA.set(
            senderId,
            (totalsA.get(senderId) || 0) + amount
          );
        }

        if (gift.recipient_id === match.opponent_id) {
          totalsB.set(
            senderId,
            (totalsB.get(senderId) || 0) + amount
          );
        }
      });

      const rank = (totals: Map<string, number>): Donor[] =>
        [...totals.entries()]
          .map(([sender_id, total_price]) => ({
            id: sender_id,
            sender_id,
            total_price,
          }))
          .sort((a, b) => b.total_price - a.total_price)
          .slice(0, 3);

      const rankedA = rank(totalsA);
      const rankedB = rank(totalsB);

      const userIds = [
        ...new Set([
          ...rankedA.map((donor) => donor.sender_id),
          ...rankedB.map((donor) => donor.sender_id),
        ]),
      ];

      if (!userIds.length) {
        setDonorsA([]);
        setDonorsB([]);
        return;
      }

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      const profileList = profiles || [];

      const attachProfiles = (ranked: Donor[]): Donor[] =>
        ranked.map((donor) => ({
          ...donor,
          profile:
            profileList.find(
              (profile) => profile.id === donor.sender_id
            ) || null,
        }));

      setDonorsA(attachProfiles(rankedA));
      setDonorsB(attachProfiles(rankedB));
    } catch (error) {
      console.error("Chargement des classements du Match :", error);
      setDonorsA([]);
      setDonorsB([]);
    } finally {
      setDonorsLoading(false);
    }
  }, [id, supabase]);

  const loadLive = useCallback(async () => {
    if (!id) return;

    setLoading(true);

    try {
      const { data, error } = await supabase
        .from("lives")
        .select(
          "id,host_id,opponent_id,title,status,viewer_count,team_a_score,team_b_score,match_status,match_started_at,match_ends_at,match_duration_seconds"
        )
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        setLive(null);
        return;
      }

      setLive(data as Live);

      const userIds = [
        data.host_id,
        ...(data.opponent_id ? [data.opponent_id] : []),
      ];

      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      const profileList = (profiles || []) as Profile[];

      setHost(
        profileList.find((profile) => profile.id === data.host_id) || null
      );

      setOpponent(
        data.opponent_id
          ? profileList.find(
              (profile) => profile.id === data.opponent_id
            ) || null
          : null
      );

      if (data.opponent_id) {
        const { data: opponentLive } = await supabase
          .from("lives")
          .select("id")
          .eq("host_id", data.opponent_id)
          .eq("status", "live")
          .neq("id", id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        setOpponentLiveId(opponentLive?.id || "");
      } else {
        setOpponentLiveId("");
      }
    } catch (error) {
      console.error("Chargement du Match Live :", error);
      setLive(null);
    } finally {
      setLoading(false);
    }
  }, [id, supabase]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    giftAnimationConfigRef.current = DEFAULT_MATCH_GIFT_CONFIG;
    setGiftAnimationConfig(DEFAULT_MATCH_GIFT_CONFIG);
    void supabase.from("gift_animation_config")
      .select("combo_window_ms,max_pending_animations,max_visible_banners,max_visible_overlays,max_visible_fullscreen")
      .eq("id", true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) { console.error("Configuration des animations cadeaux indisponible :", error); return; }
        const config = { ...DEFAULT_MATCH_GIFT_CONFIG, ...(data as MatchGiftAnimationConfig), combo_window_ms: Number(data.combo_window_ms) > 0 ? Number(data.combo_window_ms) : 5000, max_pending_animations: 10, max_visible_banners: 3, max_visible_overlays: 1, max_visible_fullscreen: 1 };
        giftAnimationConfigRef.current = config;
        setGiftAnimationConfig(config);
      });
    return () => { cancelled = true; };
  }, [id, supabase]);
  useEffect(() => {
    void loadLive();
    void loadDonors();

    giftQueueCountRef.current = 0;
    activeBannerIdsRef.current.clear();
    recentBannerCombosRef.current.clear();
    setGiftBannerQueue([]);
    setGiftPremiumQueue([]);
    setGiftEliteQueue([]);
    const seenGiftIds = new Set<string>();
    const channel = supabase
      .channel(`match-page-${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lives",
          filter: `id=eq.${id}`,
        },
        (payload) => {
          setLive((current) =>
            current
              ? { ...current, ...(payload.new as Partial<Live>) }
              : (payload.new as Live)
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "live_gifts",
          filter: `live_id=eq.${id}`,
        },
        async ({ new: row }) => {
          void loadDonors();
          const giftRow = row as { id: string; gift_id: string; sender_id: string; quantity: number };
          if (!giftRow?.id || !giftRow.gift_id || !giftRow.sender_id || seenGiftIds.has(giftRow.id)) return;
          seenGiftIds.add(giftRow.id);
          const [{ data: gift }, { data: sender }] = await Promise.all([
            supabase.from("gifts").select("name,icon,icon_url,animation_url,model_url,price,category,animation_duration_ms,sound_key,sound_url,animation_style").eq("id", giftRow.gift_id).maybeSingle(),
            supabase.from("profiles").select("username,full_name,avatar_url").eq("id", giftRow.sender_id).maybeSingle(),
          ]);
          if (!gift?.name) return;
          const { data: tier } = await supabase.from("gift_tiers")
            .select("type_animation")
            .lte("price_min", Number(gift.price || 0))
            .gte("price_max", Number(gift.price || 0))
            .order("sort_order", { ascending: true })
            .limit(1)
            .maybeSingle();
          const presentation = tier?.type_animation;
          if (presentation !== "banner" && presentation !== "overlay" && presentation !== "fullscreen") return;
          const animation: MatchGiftAnimation = {
            id: giftRow.id,
            giftId: giftRow.gift_id,
            senderId: giftRow.sender_id,
            icon: gift.icon || "",
            iconUrl: gift.icon_url || `/api/gifts/icons/${giftRow.gift_id}`,
            animationUrl: gift.animation_url || null,
            modelUrl: gift.model_url || null,
            animationType: presentation,
            senderAvatarUrl: sender?.avatar_url || null,
            updatedAt: Date.now(),
            name: gift.name,
            senderName: sender?.full_name || sender?.username || "Un spectateur",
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
          if (!animationConfig) {
            const { data: configData } = await supabase.from("gift_animation_config")
              .select("combo_window_ms,max_pending_animations,max_visible_banners,max_visible_overlays,max_visible_fullscreen")
              .eq("id", true)
              .maybeSingle();
            if (configData) {
              animationConfig = { ...DEFAULT_MATCH_GIFT_CONFIG, ...(configData as MatchGiftAnimationConfig), combo_window_ms: Number(configData.combo_window_ms) > 0 ? Number(configData.combo_window_ms) : 5000, max_pending_animations: 10, max_visible_banners: 3, max_visible_overlays: 1, max_visible_fullscreen: 1 };
              giftAnimationConfigRef.current = animationConfig;
              setGiftAnimationConfig(animationConfig);
            }
          }
          if (!animationConfig) return;
          const now = Date.now();
          const pendingCount = giftQueueCountRef.current;
          if (presentation === "banner") {
            const comboKey = `${giftRow.sender_id}:${giftRow.gift_id}`;
            const recent = recentBannerCombosRef.current.get(comboKey);
            const withinComboWindow = !!recent && now - recent.updatedAt < animationConfig.combo_window_ms;
            const comboQuantity = withinComboWindow ? recent.quantity + animation.quantity : animation.quantity;
            const comboId = withinComboWindow && activeBannerIdsRef.current.has(recent.id) ? recent.id : animation.id;
            if (withinComboWindow && activeBannerIdsRef.current.has(recent.id)) {
              setGiftBannerQueue((previous) => previous.map((item) => item.id === recent.id ? { ...item, quantity: comboQuantity, updatedAt: now } : item));
              recentBannerCombosRef.current.set(comboKey, { id: recent.id, quantity: comboQuantity, updatedAt: now });
            } else if (pendingCount < animationConfig.max_pending_animations) {
              activeBannerIdsRef.current.add(comboId);
              giftQueueCountRef.current += 1;
              setGiftBannerQueue((previous) => [...previous, { ...animation, id: comboId, quantity: comboQuantity, updatedAt: now, presentationType: "banner" }]);
              recentBannerCombosRef.current.set(comboKey, { id: comboId, quantity: comboQuantity, updatedAt: now });
            }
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
      )
      .subscribe();

    const refresh = window.setInterval(() => {
      void loadLive();
      void loadDonors();
    }, 20000);

    return () => {
      window.clearInterval(refresh);
      void supabase.removeChannel(channel);
    };
  }, [id, supabase, loadLive, loadDonors]);

  useEffect(() => () => {
    (Object.values(boosterTimers.current) as number[]).forEach((timer) => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    if (live?.match_status !== "active") {
      countdownStarted.current = false;
      setCountdown(0);
      return;
    }
    if (countdownStarted.current) return;
    countdownStarted.current = true;
    setCountdown(3);
    let value = 3;
    const timer = window.setInterval(() => {
      value -= 1;
      setCountdown(value > 0 ? value : 0);
      if (value <= 0) window.clearInterval(timer);
    }, 850);
    return () => window.clearInterval(timer);
  }, [live?.match_status, countdownStarted]);

  useEffect(() => {
    if (!live) return;
    const nextA = Number(live.team_a_score || 0);
    const nextB = Number(live.team_b_score || 0);
    const previous = previousScores.current;
    const deltaA = previous.a === null ? 0 : Math.max(0, nextA - previous.a);
    const deltaB = previous.b === null ? 0 : Math.max(0, nextB - previous.b);
    previousScores.current = { a: nextA, b: nextB };
    if (deltaA || deltaB) {
      setScorePulse({ a: deltaA, b: deltaB });
      const timer = window.setTimeout(() => setScorePulse({ a: 0, b: 0 }), 1250);
      return () => window.clearTimeout(timer);
    }
  }, [live?.team_a_score, live?.team_b_score, live]);

  useEffect(() => {
    if (live?.match_status !== "finished") return;
    const timer = window.setTimeout(() => router.push(`/live/${id}`), 8000);
    return () => window.clearTimeout(timer);
  }, [live?.match_status, id, router]);

  useEffect(() => {
    if (!live?.match_ends_at || live.match_status !== "active") {
      setRemaining(0);
      return;
    }

    const update = () => {
      const end = new Date(live.match_ends_at!).getTime();
      setRemaining(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    };

    update();

    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [live?.match_ends_at, live?.match_status]);

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-black text-white">
        <Loader2 className="h-9 w-9 animate-spin" />
      </div>
    );
  }

  if (!live) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-black text-white">
        <p>Match Live introuvable.</p>
        <button
          onClick={() => router.push("/")}
          className="rounded-full bg-white/10 px-5 py-2 text-sm"
        >
          Retour
        </button>
      </div>
    );
  }

  const hostName =
    host?.full_name || host?.username || "Équipe A";

  const opponentName =
    opponent?.full_name || opponent?.username || "Équipe B";

  const scoreA = Number(live.team_a_score || 0);
  const scoreB = Number(live.team_b_score || 0);

  const total = scoreA + scoreB;
  const percentA = total > 0 ? (scoreA / total) * 100 : 50;

  const active = live.match_status === "active";
  const scorePalette = [
    { id: "a", gradient: "from-fuchsia-600 to-pink-500" },
    { id: "b", gradient: "from-blue-600 to-sky-400" },
    { id: "c", gradient: "from-violet-600 to-purple-500" },
    { id: "d", gradient: "from-amber-500 to-orange-400" },
  ];
  const extraSlots = previewPlayerCount - 2;
  const reservedWidth = extraSlots * 8;
  const knownTotal = scoreA + scoreB;
  const knownAWidth = knownTotal > 0 ? (scoreA / knownTotal) * (100 - reservedWidth) : (100 - reservedWidth) / 2;
  const scoreSegments = scorePalette.slice(0, previewPlayerCount).map((segment, index) => ({
    ...segment,
    width: index === 0 ? knownAWidth : index === 1 ? (100 - reservedWidth - knownAWidth) : 8,
  }));
  const boosterLabels: Record<MatchBoosterId, string> = { glove: "GANT", mist: "BRUME", time: "TEMPS+" };
  const boosterIcons: Record<MatchBoosterId, string> = { glove: "🥊", mist: "🌫️", time: "⏱️" };

  return (
    <main className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-black text-white">
      <style jsx global>{`
        @keyframes matchCount { 0% { transform: scale(2.5) rotate(-12deg); opacity:0; } 35% { transform:scale(1); opacity:1; } 100% { transform:scale(.65); opacity:0; } }
        @keyframes matchConfetti { 0% { transform:translateY(10px) rotate(0) scale(.5); opacity:0; } 25% { opacity:1; } 100% { transform:translateY(-40px) rotate(160deg) scale(1.2); opacity:0; } }
        @keyframes scorePop { 0% { transform:translate(-50%,14px) scale(.7); opacity:0; } 25% { transform:translate(-50%,0) scale(1.1); opacity:1; } 100% { transform:translate(-50%,-40px) scale(.9); opacity:0; } }
        @keyframes boosterRing { to { stroke-dashoffset: 94.25; } }
      `}</style>
      <div className="absolute left-0 right-0 top-[166px] z-[5] h-[min(36dvh,370px)] min-h-[220px]">
        {previewPlayerCount === 2 ? (
          <>
            <div className="absolute inset-0 grid grid-cols-2">
              <section className="relative min-w-0 overflow-hidden border-r border-white/35">
                <MatchVideo liveId={id} label={hostName} />
                {activeBoosters.a === "glove" && <div className={`pointer-events-none absolute inset-0 border-[3px] border-fuchsia-400 shadow-[inset_0_0_24px_rgba(217,70,239,.35)] ${boosterFading.a?"animate-pulse opacity-30":"animate-pulse opacity-100"} transition-opacity duration-300`} />}
                <div className="pointer-events-none absolute left-2 top-2 rounded-full border border-white/20 bg-black/55 px-2 py-1 text-[9px] font-black text-white/90">{scoreA>=scoreB?"1er 👑":"2e"}</div>
                {activeBoosters.a && <BoosterIndicator booster={activeBoosters.a} fading={boosterFading.a} />}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-10">
                  <p className="truncate text-[11px] font-extrabold">{hostName}</p>
                  <span className="mt-1 inline-flex rounded-full bg-gradient-to-r from-violet-600 to-pink-500 px-2 py-0.5 text-[8px] font-black">STREAMER 1</span>
                  {activeBoosters.a === "glove" && <span className="ml-1 rounded-full bg-fuchsia-500/25 px-2 py-0.5 text-[9px] font-black text-fuchsia-100">x2</span>}
                  {live.match_status === "finished" && <span className={`ml-1 inline-flex rounded-full px-2 py-0.5 text-[8px] font-black ${scoreA===scoreB?"bg-zinc-600":"text-zinc-950 bg-amber-300"}`}>{scoreA===scoreB?"ÉGALITÉ":scoreA>scoreB?"👑 GAGNÉ":"PERDU"}</span>}
                  {scorePulse.a > 0 && <span className="pointer-events-none absolute left-1/2 top-[28%] z-20 -translate-x-1/2 animate-[scorePop_1.2s_ease-out] text-xl font-black text-fuchsia-200">+{formatNumber(scorePulse.a)}</span>}
                </div>
              </section>
              <section className="relative min-w-0 overflow-hidden">
                {opponentLiveId ? <MatchVideo liveId={opponentLiveId} label={opponentName} /> : <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900 text-center"><Loader2 className="mb-2 h-6 w-6 animate-spin text-white/65" /><p className="text-[10px] text-white/60">{opponentWasConnected ? "Connexion perdue…" : "En attente…"}</p></div>}
                {activeBoosters.b === "glove" && <div className={`pointer-events-none absolute inset-0 border-[3px] border-sky-400 shadow-[inset_0_0_24px_rgba(56,189,248,.35)] ${boosterFading.b?"animate-pulse opacity-30":"animate-pulse opacity-100"} transition-opacity duration-300`} />}
                <div className="pointer-events-none absolute left-2 top-2 rounded-full border border-white/20 bg-black/55 px-2 py-1 text-[9px] font-black text-white/90">{scoreB>scoreA?"1er 👑":"2e"}</div>
                {activeBoosters.b && <BoosterIndicator booster={activeBoosters.b} fading={boosterFading.b} />}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-10 text-right">
                  <p className="truncate text-[11px] font-extrabold">{opponentName}</p>
                  <span className="mt-1 inline-flex rounded-full bg-gradient-to-r from-blue-600 to-sky-400 px-2 py-0.5 text-[8px] font-black">STREAMER 2</span>
                  {activeBoosters.b === "glove" && <span className="ml-1 rounded-full bg-sky-500/25 px-2 py-0.5 text-[9px] font-black text-sky-100">x2</span>}
                  {live.match_status === "finished" && <span className={`ml-1 inline-flex rounded-full px-2 py-0.5 text-[8px] font-black ${scoreA===scoreB?"bg-zinc-600":"text-zinc-950 bg-amber-300"}`}>{scoreA===scoreB?"ÉGALITÉ":scoreB>scoreA?"👑 GAGNÉ":"PERDU"}</span>}
                  {scorePulse.b > 0 && <span className="pointer-events-none absolute left-1/2 top-[28%] z-20 -translate-x-1/2 animate-[scorePop_1.2s_ease-out] text-xl font-black text-sky-200">+{formatNumber(scorePulse.b)}</span>}
                </div>
              </section>
            </div>
            <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70 bg-gradient-to-br from-violet-600 to-pink-500 px-3 py-1.5 text-sm font-black italic shadow-[0_0_22px_rgba(217,70,239,0.6)]">VS</div>
          </>
        ) : (
          <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 gap-[2px] bg-white/15">
            {Array.from({ length: previewPlayerCount }).map((_, index) => {
              const side = index === 0 ? "a" : index === 1 ? "b" : null;
              const name = index === 0 ? hostName : index === 1 ? opponentName : `Streamer ${index + 1}`;
              const score = index === 0 ? scoreA : index === 1 ? scoreB : null;
              const rank = index === 0 ? (scoreA >= scoreB ? 1 : 2) : index === 1 ? (scoreB > scoreA ? 1 : 2) : index + 1;
              const booster = side ? activeBoosters[side] : undefined;
              const isTie = scoreA === scoreB;
              const isLoser = live.match_status === "finished" && !isTie && (index === 0 && scoreA < scoreB || index === 1 && scoreB < scoreA);
              const isWinner = live.match_status === "finished" && !isTie && (index === 0 && scoreA > scoreB || index === 1 && scoreB > scoreA);
              const accent = index === 0 ? "border-fuchsia-400" : index === 1 ? "border-sky-400" : index === 2 ? "border-violet-400" : "border-amber-400";
              return (
                <section key={index} className={`relative min-h-0 min-w-0 overflow-hidden bg-zinc-950 ${previewPlayerCount===3&&index===0?"col-span-2":""} ${booster==="glove"?(side==="a"?"ring-2 ring-inset ring-fuchsia-400":"ring-2 ring-inset ring-sky-400"):""} ${isLoser?"grayscale-[.85]":""}`}>
                  {index === 0 ? <MatchVideo liveId={id} label={hostName} /> : index === 1 && opponentLiveId ? <MatchVideo liveId={opponentLiveId} label={opponentName} /> : index === 1 ? <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900"><Loader2 className="mb-1 h-5 w-5 animate-spin text-white/60"/><span className="text-[9px] text-white/55">{opponentWasConnected?"Connexion perdue…":"En attente…"}</span></div> : <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 to-black"><Users className="mb-2 h-6 w-6 text-white/25"/><span className="text-[10px] font-bold text-white/55">À connecter</span><span className="mt-1 text-[8px] text-white/30">Flux non disponible</span></div>}
                  <div className={`absolute left-2 top-2 z-20 rounded-full border bg-black/65 px-2 py-1 text-[9px] font-black text-white ${accent}`}>{rank===1?"👑 ":""}{rank}{rank===1?"er":"e"}</div>
                  {live.match_status === "finished" && index < 2 && <div className={`absolute left-2 top-10 z-20 rounded-full px-2 py-1 text-[8px] font-black ${isTie?"bg-zinc-600 text-white":isWinner?"bg-amber-300 text-zinc-950":"bg-zinc-700 text-white"}`}>{isTie?"ÉGALITÉ":isWinner?"🥇 GAGNÉ":index===0?"🥈 PERDU":"🥈 PERDU"}</div>}
                  {isWinner && Array.from({length:10}).map((_,i)=><span key={`confetti-${i}`} className="pointer-events-none absolute z-20 animate-[matchConfetti_2s_ease-out_infinite] text-xs" style={{left:`${(i*17)%90}%`,top:`${(i*23)%65}%`,animationDelay:`${i*80}ms`}}>✦</span>)}
                  {booster && <BoosterIndicator booster={booster} fading={!!boosterFading[side || "a"]} />}
                  <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-2 pb-2 pt-7">
                    <p className="truncate text-[10px] font-extrabold text-white">{name}</p>
                    <div className="flex items-center justify-between gap-1">
                      <span className={`truncate text-[8px] font-bold ${index===0?"text-fuchsia-200":index===1?"text-sky-200":index===2?"text-violet-200":"text-amber-200"}`}>{index<2?`STREAMER ${index+1}`:"EN ATTENTE"}</span>
                      <span className="text-[10px] font-black tabular-nums text-white">{score===null?"—":side==="a"&&activeBoosters.b==="mist"||side==="b"&&activeBoosters.a==="mist"?"???":formatNumber(score)}</span>
                    </div>
                    {booster==="glove" && <span className="absolute right-2 top-0 rounded-full bg-fuchsia-500/30 px-1.5 py-0.5 text-[8px] font-black text-white">x2</span>}
                  </div>
                </section>
              );
            })}
          </div>
        )}
        {boosterAnnouncement && (
          <div className={`pointer-events-none absolute left-1/2 top-2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full border px-3 py-2 text-[10px] font-black text-white shadow-xl backdrop-blur-xl ${boosterAnnouncement.target==="a"?"border-fuchsia-300/40 bg-fuchsia-950/80":"border-sky-300/40 bg-sky-950/80"}`}>
            {boosterIcons[boosterAnnouncement.booster]} {boosterAnnouncement.target==="a"?hostName:opponentName} a activé {boosterLabels[boosterAnnouncement.booster]} !
          </div>
        )}
        {previewPlayerCount === 2 && live.match_status === "finished" && scoreA !== scoreB && <div className={`pointer-events-none absolute inset-y-0 ${scoreA>scoreB?"left-0":"right-0"} w-1/2 overflow-hidden`}>{Array.from({length:18}).map((_,i)=><span key={i} className="absolute animate-[matchConfetti_2s_ease-out_infinite] text-sm" style={{left:`${(i*17)%94}%`,top:`${(i*29)%88}%`,animationDelay:`${i*65}ms`}}>✦</span>)}</div>}
      </div>
      <div className="absolute left-2 right-2 top-[calc(166px+min(36dvh,370px)+4px)] z-10 rounded-xl border border-white/10 bg-black/45 backdrop-blur-xl">
        <div className="flex justify-end px-2 pt-1.5">
          <button type="button" onClick={() => setIsRankingOpen(true)} className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[8px] font-extrabold text-white/70"><Crown size={10} className="mr-1 inline text-amber-300"/>Donateurs</button>
        </div>
        <div className="flex">
          <DonorRanking title={previewPlayerCount>2?"APERÇU · DONATEURS 1":`TOP · ${hostName}`} donors={donorsA} loading={donorsLoading} color="pink" />
          <div className="my-2 w-px bg-white/10" />
          <DonorRanking title={previewPlayerCount>2?"APERÇU · DONATEURS 2":`TOP · ${opponentName}`} donors={donorsB} loading={donorsLoading} color="blue" />
        </div>
      </div>
      {countdown > 0 && <div className="pointer-events-none absolute inset-0 z-[80] flex items-center justify-center bg-black/45"><span key={countdown} className="animate-[matchCount_850ms_ease-out] text-8xl font-black italic text-white drop-shadow-[0_0_35px_rgba(217,70,239,0.9)]">{countdown}</span></div>}
      <div className="absolute left-2 right-2 top-[calc(166px+min(34dvh,360px)+4px)] z-10 flex rounded-xl border border-white/10 bg-black/45 backdrop-blur-xl">
        <DonorRanking title={`TOP · ${hostName}`} donors={donorsA} loading={donorsLoading} color="pink" />
        <div className="my-2 w-px bg-white/10" />
        <DonorRanking title={`TOP · ${opponentName}`} donors={donorsB} loading={donorsLoading} color="blue" />
      </div>
      {countdown > 0 && <div className="pointer-events-none absolute inset-0 z-[80] flex items-center justify-center bg-black/45"><span key={countdown} className="animate-[matchCount_850ms_ease-out] text-8xl font-black italic text-white drop-shadow-[0_0_35px_rgba(217,70,239,0.9)]">{countdown}</span></div>}
      <header className="relative z-20 px-3 pt-[max(env(safe-area-inset-top),10px)]">
        <div className="flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 via-violet-500 to-pink-500 font-black">M</div>
            <span className="text-sm font-black">moshi</span>
            <span className="rounded-full border border-fuchsia-300/20 bg-white/10 px-2 py-1 text-[9px] font-extrabold tracking-wider"><Trophy className="mr-1 inline h-3 w-3 text-amber-300" />BATTLE</span>
            <div className="flex items-center gap-1">
              {previewPlayerCount>2 && <span className="text-[7px] font-black tracking-wider text-violet-200">APERÇU</span>}
              <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-black/45 p-0.5">
                {([2,3,4] as const).map((count) => <button key={count} type="button" onClick={() => setPreviewPlayerCount(count)} className={`h-6 min-w-6 rounded-full px-1.5 text-[9px] font-black transition ${previewPlayerCount===count?"bg-gradient-to-r from-violet-600 to-pink-500 text-white":"text-white/50"}`}>{count}</button>)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 rounded-full bg-black/40 px-2.5 py-1 text-[10px] text-white/80"><Eye size={12} />{formatNumber(Number(live.viewer_count||0))}</span>
            <button onClick={()=>router.push(`/live/${id}`)} aria-label="Quitter le Match Live" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/45"><X size={17}/></button>
          </div>
        </div>
        <div className="relative mt-2 overflow-hidden rounded-full border border-white/15 bg-black/55 shadow-[0_0_18px_rgba(139,92,246,0.15)]">
          <div className="flex h-8 w-full overflow-hidden">
            {scoreSegments.map((segment) => (
              <div key={segment.id} className={`relative flex h-full items-center justify-center overflow-hidden bg-gradient-to-r ${segment.gradient} transition-[width] duration-500`} style={{width:`${segment.width}%`}}>
                {segment.id === "a" && <span className="truncate px-1 text-[11px] font-black text-white">{activeBoosters.b === "mist" ? "???" : formatNumber(scoreA)}</span>}
                {segment.id === "b" && <span className="truncate px-1 text-[11px] font-black text-white">{activeBoosters.a === "mist" ? "???" : formatNumber(scoreB)}</span>}
                {segment.id === "c" && <span className="text-[9px] font-black text-white/90">J3</span>}
                {segment.id === "d" && <span className="text-[9px] font-black text-white/90">J4</span>}
                {segment.id === "a" && activeBoosters.a === "glove" && <span className="absolute right-1 top-0.5 rounded-full bg-black/55 px-1 text-[8px] font-black text-white">x2</span>}
                {segment.id === "b" && activeBoosters.b === "glove" && <span className="absolute left-1 top-0.5 rounded-full bg-black/55 px-1 text-[8px] font-black text-white">x2</span>}
                {(segment.id === "a" && activeBoosters.b === "mist") || (segment.id === "b" && activeBoosters.a === "mist") ? <span className={`pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-r from-white/35 via-violet-100/55 to-white/25 blur-[2px] transition-opacity duration-300 ${segment.id === "a" ? boosterFading.b ? "opacity-0" : "opacity-100" : boosterFading.a ? "opacity-0" : "opacity-100"}`} /> : null}
              </div>
            ))}
          </div>
          {previewPlayerCount === 2 && <div className="absolute left-1/2 top-1/2 z-20 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border border-white/25 bg-zinc-950/95 px-2.5 py-1 text-[10px] font-black tabular-nums text-white shadow-lg"><Clock3 size={11}/>{active?formatTime(remaining):live.match_status==="finished"?"RÉSULTAT":"EN ATTENTE"}</div>}
        </div>
        {previewPlayerCount > 2 && <div className="mt-1 flex items-start gap-1">
          {scoreSegments.map((segment) => <div key={segment.id} className="min-w-0 text-center" style={{width:`${segment.width}%`}}>
            <span className={`block truncate text-[8px] font-extrabold ${segment.id==="a"?"text-fuchsia-200":segment.id==="b"?"text-sky-200":segment.id==="c"?"text-violet-200":"text-amber-200"}`}>{segment.id==="a"?hostName:segment.id==="b"?opponentName:`Streamer ${segment.id==="c"?"3":"4"}`}</span>
            <span className="block text-[9px] font-black tabular-nums text-white">{segment.id==="a"?formatNumber(scoreA):segment.id==="b"?(activeBoosters.a==="mist"?"???":formatNumber(scoreB)):"—"}</span>
          </div>)}
        </div>}
        <div className="mt-1 flex items-center justify-center">
          <div className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black tabular-nums ${timeBonusPulse?"animate-pulse border-emerald-300/70 bg-emerald-500/25 text-emerald-100":active&&remaining<=10?"animate-pulse border-red-300/60 bg-red-600 text-white":"border-white/15 bg-black/55 text-white"}`}><Clock3 size={11}/>{active?formatTime(remaining):live.match_status==="finished"?"RÉSULTAT":"EN ATTENTE"}</div>
          {timeBonusPulse && <span className="ml-2 animate-[scorePop_1.2s_ease-out] text-[11px] font-black text-emerald-300">+30s</span>}
        </div>
        {active&&remaining>0&&remaining<=30&&<p className="mt-1 text-center text-[9px] font-extrabold uppercase tracking-[0.2em] text-amber-200">⚡ Points x2</p>}
      </header>

      <div className="flex-1" />

      <LiveMatchChat
        liveId={live.id}
        onGiftClick={() => setIsGiftPanelOpen(true)}
        onBoosterClick={() => setIsBoosterOpen(true)}
        onShareClick={() => void handleMatchShare()}
        onMoreClick={() => setIsMoreOpen(true)}
        teamAUserId={live.host_id}
        teamBUserId={live.opponent_id || undefined}
      />

      {isMoreOpen && (
        <div className="fixed inset-0 z-[55] flex items-end bg-black/60 backdrop-blur-sm" onClick={() => setIsMoreOpen(false)}>
          <section className="w-full rounded-t-3xl border-t border-white/10 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),20px)]" onClick={(event)=>event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><h2 className="text-sm font-extrabold">Plus d’options</h2><button onClick={()=>setIsMoreOpen(false)} aria-label="Fermer" className="rounded-full bg-white/10 p-2"><X size={17}/></button></div>
            <button type="button" onClick={()=>{setIsMoreOpen(false);setIsRankingOpen(value=>!value);}} className="flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left text-xs font-semibold"><Crown size={18} className="text-amber-300"/>Classement des donateurs</button>
            <button type="button" onClick={()=>{setIsMoreOpen(false);void handleMatchLike();}} className="mt-2 flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left text-xs font-semibold"><Heart size={18} className="fill-pink-500 text-pink-500"/>Envoyer un J’aime</button>
            <button type="button" onClick={()=>{setIsMoreOpen(false);void handleMatchShare();}} className="mt-2 flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left text-xs font-semibold"><Share2 size={18}/>Partager le match</button>
          </section>
        </div>
      )}
      {isRankingOpen && (
        <div className="fixed inset-0 z-[56] flex items-end bg-black/55" onClick={()=>setIsRankingOpen(false)}>
          <section className="w-full rounded-t-3xl border-t border-white/10 bg-zinc-950 p-4 pb-[max(env(safe-area-inset-bottom),20px)]" onClick={(event)=>event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-extrabold">Top donateurs</h2><button onClick={()=>setIsRankingOpen(false)}><X size={18}/></button></div>
            <div className="flex rounded-xl bg-white/5"><DonorRanking title={hostName} donors={donorsA} loading={donorsLoading} color="pink"/><div className="w-px bg-white/10"/><DonorRanking title={opponentName} donors={donorsB} loading={donorsLoading} color="blue"/></div>
          </section>
        </div>
      )}

      {visibleGiftBanners.map((gift, index) => (
        <GiftAnimation
          key={`battle-banner-${gift.id}`}
          gift={{ ...gift, presentationType: "banner" }}
          stackIndex={index}
          onComplete={() => finishGiftAnimation("banner", gift.id)}
        />
      ))}
      {activePremiumGift && (
        <GiftAnimation
          key={`battle-premium-${activePremiumGift.id}`}
          gift={{ ...activePremiumGift, presentationType: "overlay" }}
          onComplete={() => finishGiftAnimation("overlay", activePremiumGift.id)}
        />
      )}
      {activeEliteGift && (
        <GiftAnimation
          key={`battle-elite-${activeEliteGift.id}`}
          gift={{ ...activeEliteGift, presentationType: "fullscreen" }}
          onComplete={() => finishGiftAnimation("fullscreen", activeEliteGift.id)}
        />
      )}

      <GiftPanel
        isOpen={isGiftPanelOpen}
        onClose={() => setIsGiftPanelOpen(false)}
        onSendGift={(gift, quantity, recipientId) =>
          handleMatchGift(gift, quantity, recipientId)
        }
        balance={walletBalance}
        liveId={live.id}
        previewPlayerCount={previewPlayerCount}
      />
      <MatchBoosterPanel
        isOpen={isBoosterOpen}
        onClose={() => setIsBoosterOpen(false)}
        target={boosterTarget}
        onTargetChange={setBoosterTarget}
        activeByTarget={activeBoosters}
        onActivate={activateBoosterPreview}
        names={{ a: hostName, b: opponentName }}
      />
    </main>
  );
}
