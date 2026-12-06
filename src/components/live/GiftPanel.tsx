
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  X,
  Plus,
  Gift as GiftIcon,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import CoinRechargeExperience from "@/components/wallet/CoinRechargeExperience";
import Gift3DStage from "@/components/live/Gift3DStage";

interface Gift {
  id: string;
  name: string;
  icon: string | null;
  iconUrl: string;
  animationUrl?: string | null;
  modelUrl?: string | null;
  animationType?: "none" | "banner" | "overlay" | "fullscreen";
  coinTier?: "populaire" | "premium" | "elite" | null;
  price: number;
  category: string;
  animationTier?: string | null;
  animationDurationMs?: number | null;
  soundKey?: string | null;
  animationStyle?: string | null;
}

interface GiftTier {
  id: string;
  name: string;
  priceMin: number;
  priceMax: number;
  typeAnimation: "banner" | "overlay" | "fullscreen";
  sortOrder: number;
}

interface GiftRecipient {
  id: string;
  label: string;
  avatarUrl?: string | null;
}

interface GiftPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onSendGift: (
    gift: Gift,
    quantity?: number,
    recipientId?: string
  ) => void | Promise<void>;
  balance: number;
  liveId?: string;
  previewPlayerCount?: 2 | 3 | 4;
}

const THEME_CATEGORIES = [
  { id: "animaux", label: "Animaux & poissons" },
  { id: "royal", label: "Royal & prestige" },
  { id: "vehicules", label: "Voitures de luxe" },
  { id: "nourriture", label: "Nourriture" },
  { id: "maisons", label: "Maisons & châteaux" },
  { id: "amour", label: "Amour & relations" },
  { id: "fin_annee", label: "Fin d’année" },
  { id: "ceremonies", label: "Cérémonies & événements" },
  { id: "nature", label: "Nature & paysages" },
  { id: "fantaisie", label: "Fantaisie" },
  { id: "musique", label: "Musique & spectacle" },
] as const;

export default function GiftPanel({
  isOpen,
  onClose,
  onSendGift,
  balance,
  liveId,
  previewPlayerCount = 2,
}: GiftPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const touchStartY = useRef<number | null>(null);
  const longPressTimer = useRef<number | null>(null);

  const [gifts, setGifts] = useState<Gift[]>([]);
  const [giftTiers, setGiftTiers] = useState<GiftTier[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [tier, setTier] = useState("populaire");
  const [selectedCategory, setSelectedCategory] = useState("tous");
  const [selectedGift, setSelectedGift] = useState<Gift | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [recipients, setRecipients] = useState<GiftRecipient[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState("");
  const [comboReady, setComboReady] = useState(false);
  const [comboWindowMs, setComboWindowMs] = useState(0);
  const [comboPressMs, setComboPressMs] = useState(0);
  const [comboProgressKey, setComboProgressKey] = useState(0);
  const [panelTab, setPanelTab] = useState<"catalog" | "bag">("catalog");
  const [bagItems, setBagItems] = useState<Array<{id:string;gift_id:string;unlock_at:string;expires_at:string;name:string;icon_url:string|null;price:number}>>([]);
  const [bagSendingId, setBagSendingId] = useState<string | null>(null);
  const [bagNotice, setBagNotice] = useState("");
  const [bagNow, setBagNow] = useState(Date.now());
  const previouslyAvailableBagIds = useRef<Set<string>>(new Set());
  const [rechargeOpen, setRechargeOpen] = useState(false);
  const [rechargeRequiredCoins, setRechargeRequiredCoins] = useState(0);
  const [minimumCoinPurchase, setMinimumCoinPurchase] = useState(0);
  const [liveBalance, setLiveBalance] = useState(balance);

  const loadGifts = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    const { data, error } = await supabase
      .from("gifts")
      .select("id,name,icon,icon_url,animation_url,model_url,animation_type,coin_tier,price,category,animation_tier,animation_duration_ms,sound_key,animation_style")
      .eq("is_active", true)
      .in("category", THEME_CATEGORIES.map((item) => item.id))
      .order("price", { ascending: true });

    const { data: tierRows, error: tierError } = await supabase
      .from("gift_tiers")
      .select("id,name,price_min,price_max,type_animation,sort_order")
      .order("sort_order", { ascending: true });
    const { data: economyConfig, error: economyError } = await supabase
      .from("coin_economy_config")
      .select("min_purchase_coins")
      .eq("id", true)
      .maybeSingle();
    const { data: animationConfig, error: animationConfigError } = await supabase
      .from("gift_animation_config")
      .select("combo_window_ms,combo_press_ms")
      .eq("id", true)
      .maybeSingle();

    if (error || tierError || economyError || !economyConfig) {
      console.error("Chargement cadeaux:", error || tierError);
      setGifts([]);
      setGiftTiers([]);
      setLoadError((error || tierError || economyError || animationConfigError)?.message || "Configuration des cadeaux ou du portefeuille indisponible.");
      setLoading(false);
      return;
    }

    const minimumCoins = Number(economyConfig.min_purchase_coins);
    if (!Number.isSafeInteger(minimumCoins) || minimumCoins < 1) {
      setLoadError("Le minimum de recharge des coins n’est pas configuré.");
      setLoading(false);
      return;
    }
    setMinimumCoinPurchase(minimumCoins);

    const normalizedTiers: GiftTier[] = (tierRows || []).map((item) => ({
      id: item.id === "popular" ? "populaire" : String(item.id),
      name: String(item.name || ""),
      priceMin: Number(item.price_min),
      priceMax: Number(item.price_max),
      typeAnimation: item.type_animation,
      sortOrder: Number(item.sort_order),
    })).filter((item) => item.name && Number.isInteger(item.priceMin) && Number.isInteger(item.priceMax));
    setGiftTiers(normalizedTiers);
    setComboWindowMs(Number(animationConfig?.combo_window_ms || 0));
    setComboPressMs(Number(animationConfig?.combo_press_ms || 0));
    if (animationConfigError || !animationConfig) console.warn("Configuration des combos cadeaux non disponible avant migration Partie 2.", animationConfigError);

    const normalized: Gift[] = (data || [])
      .filter((item) => item.id && item.name && Number(item.price) > 0)
      .map((item) => ({
        id: item.id,
        name: item.name,
        icon: item.icon || null,
        iconUrl: item.icon_url || `/api/gifts/icons/${item.id}`,
        animationUrl: item.animation_url || null,
        modelUrl: item.model_url || null,
        animationType: item.animation_type || "none",
        coinTier: item.coin_tier || null,
        price: Number(item.price),
        category: THEME_CATEGORIES.some((entry) => entry.id === item.category)
          ? String(item.category)
          : "animaux",
        animationTier: item.animation_tier || null,
        animationDurationMs: Number(item.animation_duration_ms || 0) || null,
        soundKey: item.sound_key || null,
        animationStyle: item.animation_style || null,
      }));

    setGifts(normalized);
    setSelectedGift((current) =>
      current
        ? normalized.find((gift) => gift.id === current.id) || null
        : null
    );

    if (!normalized.length) {
      setLoadError("Aucun cadeau disponible.");
    }

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    if (isOpen) void loadGifts();
  }, [isOpen, loadGifts]);

  useEffect(() => {
    if (!isOpen || !liveId) return;

    let cancelled = false;

    const loadRecipients = async () => {
      const { data: live, error } = await supabase
        .from("lives")
        .select("host_id,opponent_id,match_status")
        .eq("id", liveId)
        .maybeSingle();

      if (
        cancelled ||
        error ||
        !live ||
        live.match_status !== "active" ||
        !live.opponent_id
      ) {
        if (!cancelled) {
          setRecipients([]);
          setSelectedRecipientId("");
        }
        return;
      }

      const ids = [live.host_id, live.opponent_id];

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", ids);

      if (cancelled) return;

      const options = ids.map((id, index) => {
        const profile = profiles?.find((item) => item.id === id);

        return {
          id,
          label:
            profile?.full_name ||
            profile?.username ||
            (index === 0 ? "Équipe A" : "Équipe B"),
          avatarUrl: profile?.avatar_url || null,
        };
      });

      setRecipients(options);
      setSelectedRecipientId((current) =>
        options.some((item) => item.id === current)
          ? current
          : options[0]?.id || ""
      );
    };

    void loadRecipients();

    const channel = supabase
      .channel(`gift-match-target-${liveId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lives",
          filter: `id=eq.${liveId}`,
        },
        () => void loadRecipients()
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [isOpen, liveId, supabase]);

  useEffect(() => { setLiveBalance(balance); }, [balance]);
  useEffect(() => { const timer = window.setInterval(() => setBagNow(Date.now()), 60000); return () => window.clearInterval(timer); }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadBag = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;
      const { data } = await supabase.from("gift_bag")
        .select("id,gift_id,unlock_at,expires_at,gifts!inner(id,name,icon_url,price)")
        .eq("user_id", user.id).is("sent_at", null).gt("expires_at", new Date().toISOString())
        .order("unlock_at", { ascending: true });
      if (cancelled) return;
      const rows = (data || []).map((row: any) => ({ id: row.id, gift_id: row.gift_id, unlock_at: row.unlock_at, expires_at: row.expires_at, name: row.gifts?.name || "Cadeau Moshi", icon_url: row.gifts?.icon_url || null, price: Number(row.gifts?.price || 0) }));
      setBagItems(rows);
      previouslyAvailableBagIds.current = new Set(rows.filter((row) => new Date(row.unlock_at).getTime() <= Date.now()).map((row) => row.id));
      const availableCount = rows.filter((row) => new Date(row.unlock_at).getTime() <= Date.now()).length;
      const lockedCount = rows.length - availableCount;
      if (availableCount > 0) setBagNotice(`${availableCount} cadeau${availableCount > 1 ? "x" : ""} offert${availableCount > 1 ? "s" : ""} ${availableCount > 1 ? "sont" : "est"} disponible${availableCount > 1 ? "s" : ""} dans ton sac.`);
      else if (lockedCount > 0) setBagNotice("Tes prochains cadeaux apparaîtront automatiquement dans ton sac après leur compte à rebours.");
      else setBagNotice("");
    };
    void loadBag();
    return () => { cancelled = true; };
  }, [isOpen, supabase]);

  const activeBagItems = useMemo(() => bagItems.filter((item) => new Date(item.expires_at).getTime() > bagNow), [bagItems, bagNow]);

  useEffect(() => {
    const nowAvailable = bagItems.filter((item) => new Date(item.unlock_at).getTime() <= bagNow && new Date(item.expires_at).getTime() > bagNow);
    const newlyAvailable = nowAvailable.filter((item) => !previouslyAvailableBagIds.current.has(item.id));
    if (newlyAvailable.length) setBagNotice(`${newlyAvailable.map((item) => item.name).join(", ")} ${newlyAvailable.length > 1 ? "sont maintenant disponibles" : "est maintenant disponible"} dans ton sac.`);
    previouslyAvailableBagIds.current = new Set(nowAvailable.map((item) => item.id));
  }, [bagItems, bagNow]);

  const sendBagGift = async (item: (typeof bagItems)[number]) => {
    if (!liveId || bagSendingId || new Date(item.unlock_at).getTime() > Date.now()) return;
    setBagSendingId(item.id);
    try {
      const { error } = await supabase.rpc("send_gift_from_bag", { p_live_id: liveId, p_bag_item_id: item.id, p_recipient_id: selectedRecipientId || null, p_request_id: crypto.randomUUID() });
      if (error) throw error;
      setBagItems((previous) => previous.filter((gift) => gift.id !== item.id));
    } catch (error) { console.error("Envoi cadeau du sac:", error); setBagNotice(error instanceof Error ? error.message : "Impossible d’envoyer ce cadeau."); }
    finally { setBagSendingId(null); }
  };

  const activeTierId = giftTiers.some((item) => item.id === tier) ? tier : giftTiers[0]?.id || "populaire";
  const filteredGifts = useMemo(() => gifts
    .filter((gift) => gift.coinTier === activeTierId && (selectedCategory === "tous" || gift.category === selectedCategory))
    .sort((a, b) => a.price - b.price), [gifts, activeTierId, selectedCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const preloaded: HTMLImageElement[] = [];
    const animationHints: HTMLLinkElement[] = [];
    filteredGifts.forEach((gift) => {
      if (gift.iconUrl) {
        const image = new window.Image();
        image.decoding = "async";
        image.src = gift.iconUrl;
        preloaded.push(image);
      }
      if (gift.animationUrl) {
        const link = document.createElement("link");
        link.rel = "prefetch";
        link.as = "fetch";
        link.href = gift.animationUrl;
        link.crossOrigin = "anonymous";
        document.head.appendChild(link);
        animationHints.push(link);
      }
    });
    return () => {
      preloaded.forEach((image) => { image.src = ""; });
      animationHints.forEach((link) => link.remove());
    };
  }, [isOpen, filteredGifts]);

  const safeBalance = Math.max(0, Number(liveBalance) || 0);
  const totalPrice = selectedGift
    ? selectedGift.price * quantity
    : 0;

  const maxQuantity = selectedGift
    ? Math.floor(safeBalance / selectedGift.price)
    : 1;

  const canAfford =
    !!selectedGift &&
    maxQuantity >= quantity &&
    totalPrice <= safeBalance;
  const missingCoins = Math.max(0, totalPrice - safeBalance);
  const requiredRechargeCoins = Math.max(minimumCoinPurchase, missingCoins);

  const handleSend = async (keepOpen = false) => {
    if (!selectedGift || !canAfford || sending) return;

    try {
      setSending(true);

      await onSendGift(
        selectedGift,
        quantity,
        selectedRecipientId || undefined
      );

      if (!keepOpen) {
        setSelectedGift(null);
        setQuantity(1);
        onClose();
      }
    } catch (error) {
      console.error("Erreur envoi cadeau:", error);
    } finally {
      setSending(false);
    }
  };

  const handleClose = () => {
    if (!sending) onClose();
  };

  const beginLongPress = (gift: Gift) => {
    if (gift.animationTier !== "banner" || selectedGift?.id !== gift.id) return;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      setComboReady(true);
      setComboProgressKey((value) => value + 1);
      window.setTimeout(() => setComboReady(false), comboWindowMs);
    }, comboPressMs);
  };

  const clearLongPress = () => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  const closeBySwipe = (endY: number) => {
    if (touchStartY.current !== null && endY - touchStartY.current > 65) handleClose();
    touchStartY.current = null;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.button type="button" aria-label="Fermer les cadeaux" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={handleClose} className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-[2px]" />
          <motion.section
            role="dialog" aria-modal="true" aria-label="Cadeaux Moshi"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 260 }}
            className="fixed inset-x-0 bottom-0 z-[70] flex h-[55dvh] max-h-[68dvh] min-h-[390px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#160D25] shadow-[0_-18px_70px_rgba(0,0,0,.5)]"
          >
            <div className="shrink-0 border-b border-white/10 px-4 pb-3 pt-2" onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={(event) => closeBySwipe(event.changedTouches[0]?.clientY ?? 0)}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-extrabold leading-tight text-white">Cadeaux Moshi</h2>
                  <p className="mt-0.5 text-[11px] text-white/45">Fais plaisir à ton créateur préféré</p>
                  <button type="button" onClick={() => { setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase); setRechargeOpen(true); }} className="mt-1 text-left text-[10px] font-bold text-amber-200">Ton portefeuille · {safeBalance.toLocaleString("fr-FR")} coins</button>
                </div>
                <button type="button" onClick={handleClose} disabled={sending} aria-label="Fermer" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-90"><X size={19} /></button>
              </div>
            </div>

            {recipients.length > 1 && (
              <div className="shrink-0 border-b border-white/10 px-4 py-2">
                <p className="mb-2 text-[11px] font-bold text-white/60">Choisir le destinataire</p>
                <div className="flex items-start gap-4">
                  {recipients.map((recipient, index) => (
                    <button key={recipient.id} type="button" onClick={() => setSelectedRecipientId(recipient.id)} className="flex min-w-0 flex-1 flex-col items-center gap-1" aria-pressed={selectedRecipientId === recipient.id}>
                      <span className={cn("relative h-9 w-9 overflow-hidden rounded-full border-2 p-0.5 transition", selectedRecipientId === recipient.id ? index === 0 ? "border-fuchsia-300 shadow-[0_0_14px_rgba(217,70,239,.45)]" : "border-sky-300 shadow-[0_0_14px_rgba(56,189,248,.4)]" : "border-white/15 opacity-65")}>
                        {recipient.avatarUrl ? <Image src={recipient.avatarUrl} alt="" width={36} height={36} unoptimized className="h-full w-full rounded-full object-cover" /> : <span className="flex h-full w-full items-center justify-center rounded-full bg-white/10 text-xs font-black text-white">{recipient.label.charAt(0).toUpperCase()}</span>}
                      </span>
                      <span className={cn("max-w-full truncate text-[9px] font-bold", selectedRecipientId === recipient.id ? index === 0 ? "text-fuchsia-200" : "text-sky-200" : "text-white/55")}>{recipient.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="shrink-0 border-b border-white/10 px-3 py-2.5">
              <div className="mb-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPanelTab("catalog")} aria-pressed={panelTab === "catalog"} className={cn("rounded-xl py-2 text-xs font-extrabold", panelTab === "catalog" ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/60")}>Cadeaux</button>
                <button type="button" onClick={() => setPanelTab("bag")} aria-pressed={panelTab === "bag"} className={cn("rounded-xl py-2 text-xs font-extrabold", panelTab === "bag" ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/60")}>Mon sac ({activeBagItems.length})</button>
              </div>
              {panelTab === "catalog" && (
                <>
                  <div className="mb-2 grid grid-cols-3 gap-2">
                    {giftTiers.map((item) => (
                      <button key={item.id} type="button" onClick={() => { setTier(item.id); setSelectedGift(null); setQuantity(1); setComboReady(false); }} aria-pressed={tier === item.id} className={cn("flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-xl px-1.5 py-2 text-center transition", tier === item.id ? "moshi-gradient text-white shadow-[0_4px_18px_rgba(190,70,235,.25)]" : "border border-white/10 bg-white/[0.05] text-white/65")}>
                        <span className="text-[12px] font-extrabold leading-tight">{item.name}</span>
                        <span className="mt-1 w-full whitespace-normal break-words text-[clamp(8px,2.4vw,10px)] font-semibold leading-tight opacity-85">{item.priceMin.toLocaleString("fr-FR")} - {item.priceMax.toLocaleString("fr-FR")} coins</span>
                      </button>
                    ))}
                  </div>
                  <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1.5" aria-label="Thèmes des cadeaux">
                    <button type="button" onClick={() => { setSelectedCategory("tous"); setSelectedGift(null); }} aria-pressed={selectedCategory === "tous"} className={cn("shrink-0 rounded-full px-3 py-1.5 text-[10px] font-extrabold transition", selectedCategory === "tous" ? "moshi-gradient text-white" : "border border-white/10 bg-white/[0.05] text-white/60")}>Tous</button>
                    {THEME_CATEGORIES.map((item) => (
                      <button key={item.id} type="button" onClick={() => { setSelectedCategory(item.id); setSelectedGift(null); }} aria-pressed={selectedCategory === item.id} className={cn("shrink-0 rounded-full px-3 py-1.5 text-[10px] font-extrabold transition", selectedCategory === item.id ? "moshi-gradient text-white" : "border border-white/10 bg-white/[0.05] text-white/60")}>{item.label}</button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2">
              {panelTab === "bag" ? (
                <div className="space-y-2">
                  {bagNotice && <p className="rounded-xl bg-white/[0.06] p-3 text-[10px] leading-relaxed text-white/65">{bagNotice}</p>}
                  {activeBagItems.length === 0 ? <div className="py-8 text-center text-xs text-white/55">Ton sac est vide pour le moment.</div> : activeBagItems.map((item) => {
                    const locked = new Date(item.unlock_at).getTime() > Date.now();
                    const hours = Math.max(1, Math.ceil((new Date(item.unlock_at).getTime() - bagNow) / 3600000));
                    const expiryHours = Math.max(1, Math.ceil((new Date(item.expires_at).getTime() - bagNow) / 3600000));
                    const expiryLabel = expiryHours >= 24 ? `Expire dans ${Math.ceil(expiryHours / 24)} j` : `Expire dans ${expiryHours} h`;
                    return <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
                      <img src={item.icon_url || `/api/gifts/icons/${item.gift_id}`} alt={item.name} className="h-12 w-12 object-contain"/>
                      <div className="min-w-0 flex-1"><p className="text-xs font-extrabold text-white">{item.name}</p><p className="text-[10px] text-white/45">{locked ? `Disponible dans environ ${hours} h` : expiryLabel}</p></div>
                      <button disabled={locked || bagSendingId===item.id} onClick={() => void sendBagGift(item)} className="rounded-full bg-gradient-to-r from-fuchsia-500 to-sky-500 px-3 py-2 text-[10px] font-extrabold text-white disabled:opacity-40">{bagSendingId===item.id ? "…" : locked ? "Bientôt" : "Envoyer"}</button>
                    </div>;
                  })}
                </div>
              ) : (
                <>
              {loading ? (
                <div className="flex justify-center py-10"><div className="h-8 w-8 animate-spin rounded-full border-2 border-white/25 border-t-fuchsia-400" /></div>
              ) : loadError ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <GiftIcon size={32} className="text-white/30" /><p className="max-w-[280px] text-xs text-red-300">{loadError}</p>
                  <button type="button" onClick={() => void loadGifts()} className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white"><RefreshCw size={14} /> Réessayer</button>
                </div>
              ) : filteredGifts.length === 0 ? (
                <div className="flex flex-col items-center py-10 text-center"><GiftIcon size={32} className="mb-2 text-white/30" /><p className="text-xs text-white/60">Aucun cadeau dans cette gamme de Coins.</p></div>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {filteredGifts.map((gift) => {
                    const selected = selectedGift?.id === gift.id;
                    return (
                      <motion.div key={gift.id} layout className={cn("relative flex min-w-0 flex-col items-center rounded-[17px] border p-2 text-center transition", selected ? "border-transparent bg-gradient-to-br from-fuchsia-500/20 via-violet-500/15 to-sky-500/20 shadow-[0_0_0_1px_rgba(232,121,249,.65),0_0_18px_rgba(168,85,247,.2)]" : "border-white/[0.07] bg-white/[0.035]")}>
                        <button type="button" disabled={sending} onPointerDown={() => beginLongPress(gift)} onPointerUp={clearLongPress} onPointerCancel={clearLongPress} onPointerLeave={clearLongPress} onClick={() => {
                          if (selected) {
                            if (gift.animationTier === "banner") { setComboReady(true); setComboProgressKey((value) => value + 1); window.setTimeout(() => setComboReady(false), comboWindowMs); }
                            return;
                          }
                          setSelectedGift(gift); setQuantity(1); setComboReady(false);
                        }} aria-pressed={selected} className="flex w-full min-w-0 flex-col items-center gap-1">
                          <motion.span animate={selected ? { rotate: [0, 4, -4, 0], scale: [1, 1.05, 1] } : { rotate: 0, scale: 1 }} transition={selected ? { duration: comboWindowMs / 1000, repeat: Infinity, ease: "easeInOut" } : { duration: comboPressMs / 1000 }} className="flex h-[64px] w-full items-center justify-center">
                            {gift.modelUrl ? (
                              <Gift3DStage
                                modelUrl={gift.modelUrl}
                                giftName={gift.name}
                                animationStyle={gift.animationStyle}
                                animationTier={gift.animationTier}
                                reducedMotion
                                lazy
                                fallbackSrc={gift.iconUrl}
                                fallbackIcon={gift.icon || "🎁"}
                              />
                            ) : (
                              <img
                                src={gift.iconUrl}
                                alt={gift.name}
                                loading="lazy"
                                decoding="async"
                                draggable={false}
                                onError={(event) => { event.currentTarget.style.display = "none"; }}
                                className="h-[60px] w-[60px] object-contain drop-shadow-[0_5px_8px_rgba(0,0,0,.28)]"
                              />
                            )}
                          </motion.span>
                          <span className="line-clamp-2 min-h-[30px] w-full break-words text-center text-[12px] font-semibold leading-[15px] text-white/90">{gift.name}</span>
                          {!selected && <span className="flex items-center justify-center gap-1 text-[11px] font-extrabold tabular-nums text-amber-300"><MoshiCoin /> {gift.price.toLocaleString("fr-FR")}</span>}
                        </button>
                        {selected && <button type="button" disabled={sending} onClick={() => { if (canAfford) void handleSend(); else { setRechargeRequiredCoins(requiredRechargeCoins); setRechargeOpen(true); } }} className="moshi-gradient mt-1 flex min-h-7 w-full items-center justify-center rounded-lg px-1.5 text-[10px] font-extrabold text-white shadow-lg disabled:opacity-50">{sending ? "Envoi…" : canAfford ? "Envoyer" : "Recharger"}</button>}
                      </motion.div>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>
            <div className="shrink-0 border-t border-white/10 bg-[#10091B] px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => { setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase); setRechargeOpen(true); }} className="flex min-w-0 items-center gap-2 text-left">
                  <MoshiCoin size={22} />
                  <span className="min-w-0"><span className="block text-[9px] font-semibold uppercase tracking-wide text-white/45">Solde disponible</span><span className="block break-words text-[clamp(10px,3vw,13px)] font-extrabold tabular-nums leading-tight text-amber-300">{safeBalance.toLocaleString("fr-FR")} coins</span></span>
                </button>
                <button type="button" onClick={() => { setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase); setRechargeOpen(true); }} className="moshi-gradient flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-[11px] font-extrabold text-white shadow-lg"><Plus size={14} /> Recharger</button>
              </div>
              {selectedGift && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate text-[10px] font-bold text-white/75">{selectedGift.name}</p>
                    <span className="shrink-0 text-[9px] text-amber-300">{(selectedGift.price * quantity).toLocaleString("fr-FR")} coins</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 rounded-full bg-white/10 px-2 py-1">
                    <button type="button" disabled={sending || quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Diminuer la quantité" className="px-1 text-sm font-black text-white disabled:opacity-30">−</button>
                    <span className="min-w-4 text-center text-[11px] font-bold text-white">{quantity}</span>
                    <button type="button" disabled={sending || quantity >= maxQuantity} onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))} aria-label="Augmenter la quantité" className="px-1 text-sm font-black text-white disabled:opacity-30">+</button>
                  </div>
                  {comboReady && selectedGift.animationTier === "banner" && canAfford && (
                    <button key={comboProgressKey} type="button" aria-label="Renvoyer le cadeau en combo" disabled={sending} onClick={() => void handleSend(true)} className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 via-violet-500 to-sky-400 text-[10px] font-black text-white shadow-[0_0_18px_rgba(217,70,239,.45)]">
                      <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full -rotate-90"><circle cx="24" cy="24" r="21" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="2.5" /><motion.circle cx="24" cy="24" r="21" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="132" initial={{ strokeDashoffset: 0 }} animate={{ strokeDashoffset: 132 }} transition={{ duration: comboWindowMs / 1000, ease: "linear" }} /></svg>
                      COMBO
                    </button>
                  )}
                </div>
              )}
              {!canAfford && selectedGift && <p className="mt-1 text-[10px] font-semibold text-rose-300">Il te manque {missingCoins.toLocaleString("fr-FR")} coins</p>}
            </div>
          </motion.section>
          <CoinRechargeExperience
            isOpen={rechargeOpen}
            onClose={() => setRechargeOpen(false)}
            initialGiftPrice={rechargeRequiredCoins}
            onSuccess={(nextBalance) => setLiveBalance(nextBalance)}
          />
        </>
      )}
    </AnimatePresence>
  );
}

function MoshiCoin({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <defs><linearGradient id="moshi-coin-gold" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFF1A8" /><stop offset=".48" stopColor="#F7BE42" /><stop offset="1" stopColor="#B96B16" /></linearGradient></defs>
      <circle cx="12" cy="12" r="10" fill="url(#moshi-coin-gold)" stroke="#FFE8A0" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="#9B5B17" strokeOpacity=".7" strokeWidth="1" />
      <path d="M7 16V8l5 5 5-5v8" fill="none" stroke="#8C4D12" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.2 8.1Q10 4.8 14.2 6.4" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
