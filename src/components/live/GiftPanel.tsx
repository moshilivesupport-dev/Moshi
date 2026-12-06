
"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  X,
  Plus,
  Gift as GiftIcon,
  RefreshCw,
  Check,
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
  presentationType?: "banner" | "overlay" | "fullscreen";
  soundUrl?: string | null;
  price: number;
  category: string;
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
  const comboTimeoutRef = useRef<number | null>(null);

  const [gifts, setGifts] = useState<Gift[]>([]);
  const [giftTiers, setGiftTiers] = useState<GiftTier[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [tier, setTier] = useState("all");
  const [selectedCategory, setSelectedCategory] = useState("tous");
  const [filterOpen, setFilterOpen] = useState(false);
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
      .select("id,name,icon,icon_url,animation_url,model_url,animation_type,price,category,animation_duration_ms,sound_key,sound_url,animation_style")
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
    setComboWindowMs(Number(animationConfig?.combo_window_ms) > 0 ? Number(animationConfig?.combo_window_ms) : 5000);
    setComboPressMs(Number(animationConfig?.combo_press_ms) > 0 ? Number(animationConfig?.combo_press_ms) : 400);
    if (animationConfigError || !animationConfig || !animationConfig.combo_window_ms || !animationConfig.combo_press_ms) console.warn("[Moshi gifts] gift_animation_config absent ou incomplet : valeurs de repli 5000 ms / 400 ms.", animationConfigError);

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
        price: Number(item.price),
        category: THEME_CATEGORIES.some((entry) => entry.id === item.category)
          ? String(item.category)
          : "animaux",
        animationDurationMs: Number(item.animation_duration_ms || 0) || null,
        soundKey: item.sound_key || null,
        soundUrl: item.sound_url || null,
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

  const activeTierId = tier;
  const getGiftTier = useCallback((gift: Gift) => giftTiers.find((item) => gift.price >= item.priceMin && gift.price <= item.priceMax), [giftTiers]);
  const filteredGifts = useMemo(() => gifts
    .filter((gift) => (activeTierId === "all" || getGiftTier(gift)?.id === activeTierId) && (selectedCategory === "tous" || gift.category === selectedCategory))
    .sort((a, b) => a.price - b.price), [gifts, getGiftTier, activeTierId, selectedCategory]);

  useEffect(() => {
    if (!isOpen) return;
    // Précharger uniquement les icônes statiques de la gamme visible.
    // Les animations lourdes restent chargées au moment de leur lecture dans le LIVE.
    const preloaded: HTMLImageElement[] = [];
    filteredGifts.forEach((gift) => {
      if (!gift.iconUrl) return;
      const image = new window.Image();
      image.decoding = "async";
      image.src = gift.iconUrl;
      preloaded.push(image);
    });
    return () => {
      preloaded.forEach((image) => { image.src = ""; });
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
    if (getGiftTier(gift)?.typeAnimation !== "banner" || selectedGift?.id !== gift.id) return;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      if (comboTimeoutRef.current) window.clearTimeout(comboTimeoutRef.current);
      setComboReady(true);
      setComboProgressKey((value) => value + 1);
      comboTimeoutRef.current = window.setTimeout(() => setComboReady(false), comboWindowMs);
    }, comboPressMs);
  };

  const clearLongPress = () => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  useEffect(() => () => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    if (comboTimeoutRef.current) window.clearTimeout(comboTimeoutRef.current);
  }, []);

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
            className="fixed inset-x-0 bottom-0 z-[70] flex h-[76dvh] max-h-[82dvh] min-h-[min(520px,76dvh)] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#160D25] shadow-[0_-18px_70px_rgba(0,0,0,.5)]"
          >
            <div className="shrink-0 border-b border-white/10 bg-[radial-gradient(ellipse_at_top_left,rgba(217,70,239,.13),transparent_48%),radial-gradient(ellipse_at_top_right,rgba(59,130,246,.12),transparent_48%)] px-4 pb-3 pt-2" onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={(event) => closeBySwipe(event.changedTouches[0]?.clientY ?? 0)}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><GiftIcon size={19} className="text-fuchsia-300" /><h2 className="truncate text-[17px] font-black tracking-tight text-white">Catalogue cadeaux</h2></div>
                  <p className="mt-0.5 text-[10px] text-white/50">Envoie un cadeau et soutiens ton créateur préféré ✨</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => { setRechargeRequiredCoins(minimumCoinPurchase); setRechargeOpen(true); }} className="flex items-center gap-1.5 rounded-full border border-fuchsia-300/25 bg-white/[0.07] px-3 py-2 text-[10px] font-extrabold text-white shadow-[0_0_18px_rgba(217,70,239,.12)]"><MoshiCoin size={16}/>{safeBalance.toLocaleString("fr-FR")} <Plus size={12}/></button>
                  <button type="button" onClick={handleClose} disabled={sending} aria-label="Fermer" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition active:scale-90"><X size={16} /></button>
                </div>
              </div>
            </div>

            {recipients.length > 1 && (
              <div className="shrink-0 border-b border-white/10 px-3 py-1">
                <div className="flex items-center gap-3">
                  {recipients.map((recipient, index) => (
                    <button key={recipient.id} type="button" onClick={() => setSelectedRecipientId(recipient.id)} className="flex min-w-0 items-center gap-1.5" aria-pressed={selectedRecipientId === recipient.id}>
                      <span className={cn("relative h-8 w-8 overflow-hidden rounded-full border-2 p-0.5 transition", selectedRecipientId === recipient.id ? index === 0 ? "border-fuchsia-300 shadow-[0_0_14px_rgba(217,70,239,.45)]" : "border-sky-300 shadow-[0_0_14px_rgba(56,189,248,.4)]" : "border-white/15 opacity-65")}>
                        {recipient.avatarUrl ? <Image src={recipient.avatarUrl} alt="" width={32} height={32} unoptimized className="h-full w-full rounded-full object-cover" /> : <span className="flex h-full w-full items-center justify-center rounded-full bg-white/10 text-xs font-black text-white">{recipient.label.charAt(0).toUpperCase()}</span>}
                      </span>
                      <span className={cn("max-w-[72px] truncate text-[8px] font-bold", selectedRecipientId === recipient.id ? index === 0 ? "text-fuchsia-200" : "text-sky-200" : "text-white/55")}>{recipient.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="shrink-0 border-b border-white/10 px-3 py-2">
              <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button type="button" onClick={() => { setTier(giftTiers[0]?.id || "all"); setSelectedCategory("tous"); setPanelTab("catalog"); setSelectedGift(null); setQuantity(1); }} aria-pressed={panelTab === "catalog" && selectedCategory === "tous"} className={cn("shrink-0 rounded-full border px-3.5 py-2 text-[10px] font-extrabold transition", panelTab === "catalog" && selectedCategory === "tous" ? "border-transparent bg-gradient-to-r from-fuchsia-500 via-violet-500 to-sky-500 text-white shadow-[0_0_16px_rgba(217,70,239,.2)]" : "border-white/10 bg-white/[0.045] text-white/70")}>🔥 Populaire</button>
                {THEME_CATEGORIES.map((item) => {
                  const active = selectedCategory === item.id;
                  const emoji: Record<string,string> = { animaux:"🐾", royal:"👑", vehicules:"🚘", nourriture:"🍰", maisons:"🏰", amour:"💗", fin_annee:"🎉", ceremonies:"🎊", nature:"🌿", fantaisie:"✨", musique:"🎵" };
                  const shortLabels: Record<string,string> = { animaux:"Animaux", royal:"Royal", vehicules:"Véhicules", nourriture:"Gourmandises", maisons:"Maisons", amour:"Amour", fin_annee:"Fêtes", ceremonies:"Cérémonies", nature:"Nature", fantaisie:"Fantaisie", musique:"Musique" };
                  return <button key={item.id} type="button" onClick={() => { setTier("all"); setSelectedCategory(item.id); setPanelTab("catalog"); setSelectedGift(null); setQuantity(1); }} aria-pressed={active} className={cn("shrink-0 rounded-full border px-3 py-2 text-[10px] font-bold transition", active ? "border-fuchsia-300/50 bg-fuchsia-400/15 text-white shadow-[0_0_12px_rgba(217,70,239,.16)]" : "border-white/10 bg-white/[0.045] text-white/65")}>{emoji[item.id]} {shortLabels[item.id]}</button>;
                })}
                <button type="button" onClick={() => { setPanelTab("bag"); setSelectedGift(null); }} aria-pressed={panelTab === "bag"} className={cn("shrink-0 rounded-full border px-3 py-2 text-[10px] font-bold", panelTab === "bag" ? "border-sky-300/50 bg-sky-400/15 text-white" : "border-white/10 bg-white/[0.045] text-white/65")}>🎁 Mon sac ({activeBagItems.length})</button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 pt-1">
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
                <div className="grid grid-cols-3 gap-2 px-1">
                  {filteredGifts.map((gift) => {
                    const selected = selectedGift?.id === gift.id;
                    return (
                      <motion.div key={gift.id} layout className={cn("relative flex min-w-0 flex-col items-center rounded-2xl border p-2 text-center transition", selected ? "scale-[1.025] border-fuchsia-300/80 bg-gradient-to-br from-fuchsia-500/20 via-violet-500/15 to-sky-500/20 shadow-[0_0_0_1px_rgba(232,121,249,.45),0_0_14px_rgba(168,85,247,.2)]" : "border-white/[0.07] bg-white/[0.035]")}>
                        <button type="button" disabled={sending} onPointerDown={() => beginLongPress(gift)} onPointerUp={clearLongPress} onPointerCancel={clearLongPress} onPointerLeave={clearLongPress} onClick={() => {
                          // Un simple tap ne déclenche pas un Combo : seul le maintien
                          // continu pendant comboPressMs active le bouton Combo.
                          if (selected) return;
                          setSelectedGift(gift); setQuantity(1); setComboReady(false);
                        }} aria-pressed={selected} className="flex w-full min-w-0 flex-col items-center gap-1">
                          <motion.span animate={selected ? { rotate: [0, 4, -4, 0], scale: [1, 1.05, 1] } : { rotate: 0, scale: 1 }} transition={selected ? { duration: comboWindowMs / 1000, repeat: Infinity, ease: "easeInOut" } : { duration: comboPressMs / 1000 }} className="flex h-[82px] w-full items-center justify-center">
                            <img src={gift.iconUrl} alt={gift.name} loading="eager" decoding="async" draggable={false}
                              onError={(event) => { const fallback = "/api/gifts/icons/" + gift.id; if (event.currentTarget.src !== new URL(fallback, window.location.origin).href) event.currentTarget.src = fallback; else event.currentTarget.style.visibility = "hidden"; }}
                              className="h-[82px] w-[82px] max-w-full object-contain drop-shadow-[0_7px_14px_rgba(0,0,0,.4)]" />
                          </motion.span>
                          <span className="line-clamp-2 min-h-[30px] w-full break-words text-center text-[11px] font-bold leading-[14px] text-white/90">{gift.name}</span>
                          <span className="mt-1 flex items-center justify-center gap-1 text-[11px] font-extrabold tabular-nums text-amber-300"><MoshiCoin /> {gift.price.toLocaleString("fr-FR")}</span>
                        </button>
                        {selected && <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-400 to-sky-400 text-white shadow-lg"><Check size={12}/></span>}
                      </motion.div>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>

            {selectedGift && (
              <div className="shrink-0 border-t border-fuchsia-200/15 bg-[linear-gradient(110deg,rgba(217,70,239,.13),rgba(91,33,182,.16),rgba(14,165,233,.12))] px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-black/20 p-1">{selectedGift.modelUrl ? <Gift3DStage modelUrl={selectedGift.modelUrl} giftName={selectedGift.name} animationStyle={selectedGift.animationStyle} animationTier={getGiftTier(selectedGift)?.id} fallbackSrc={selectedGift.iconUrl} lazy /> : <img src={selectedGift.iconUrl} alt={selectedGift.name} className="h-full w-full object-contain"/>}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-extrabold text-white">{selectedGift.name}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-amber-300"><MoshiCoin size={13}/>{(selectedGift.price * quantity).toLocaleString("fr-FR")} Coins</p>
                    <div className="mt-1 flex items-center gap-1">
                      {[1,10,99].map((value) => <button key={value} type="button" disabled={sending || maxQuantity < value} onClick={() => setQuantity(value)} className={cn("rounded-full px-2.5 py-1 text-[9px] font-extrabold", quantity === value ? "moshi-gradient text-white" : "bg-white/10 text-white/70 disabled:opacity-30")}>x{value}</button>)}
                    </div>
                  </div>
                  <button type="button" disabled={sending} onClick={() => { if (canAfford) void handleSend(); else { setRechargeRequiredCoins(requiredRechargeCoins); setRechargeOpen(true); } }} className="moshi-gradient flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[11px] font-black text-white shadow-[0_0_18px_rgba(217,70,239,.24)] disabled:opacity-50">{sending ? "…" : canAfford ? <><GiftIcon size={14}/> Envoyer</> : "Recharger"}</button>
                </div>
                {comboReady && getGiftTier(selectedGift)?.typeAnimation === "banner" && canAfford && <button key={comboProgressKey} type="button" aria-label="Combo" disabled={sending} onClick={() => void handleSend(true)} className="mt-1 rounded-full bg-white/10 px-3 py-1 text-[9px] font-black text-white">COMBO prêt · toucher pour envoyer</button>}
              </div>
            )}
            {!canAfford && selectedGift && <p className="shrink-0 bg-[#160D25] px-3 pb-1 text-[9px] font-semibold text-rose-300">Il te manque {missingCoins.toLocaleString("fr-FR")} coins</p>}
            <div className="shrink-0 border-t border-white/10 bg-[#10091B] px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => { setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase); setRechargeOpen(true); }} className="flex min-w-0 items-center gap-2 text-left">
                  <MoshiCoin size={22} />
                  <span className="min-w-0"><span className="block text-[9px] font-semibold uppercase tracking-wide text-white/45">Solde disponible</span><span className="block break-words text-[clamp(10px,3vw,13px)] font-extrabold tabular-nums leading-tight text-amber-300">{safeBalance.toLocaleString("fr-FR")} coins</span></span>
                </button>
                <button type="button" onClick={() => { setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase); setRechargeOpen(true); }} className="moshi-gradient flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-[11px] font-extrabold text-white shadow-lg"><Plus size={14} /> Recharger</button>
              </div>
            </div>
          </motion.section>
          {filterOpen && (
            <div className="absolute inset-0 z-[90] flex items-end bg-black/55" onClick={() => setFilterOpen(false)}>
              <section className="w-full rounded-t-2xl border-t border-white/10 bg-[#211333] p-4 pb-[max(env(safe-area-inset-bottom),16px)] shadow-2xl" onClick={(event) => event.stopPropagation()}>
                <div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-extrabold text-white">Filtrer les thèmes</h3><button type="button" onClick={() => setFilterOpen(false)} aria-label="Fermer le filtre" className="rounded-full bg-white/10 p-1.5 text-white"><X size={15}/></button></div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setSelectedCategory("tous"); setSelectedGift(null); setFilterOpen(false); }} className={cn("flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-bold", selectedCategory === "tous" ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/70")}>Tous les thèmes {selectedCategory === "tous" && <Check size={14}/>}</button>
                  {THEME_CATEGORIES.map((item) => <button key={item.id} type="button" onClick={() => { setSelectedCategory(item.id); setSelectedGift(null); setFilterOpen(false); }} className={cn("flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-bold", selectedCategory === item.id ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/70")}>{item.label}{selectedCategory === item.id && <Check size={14}/>}</button>)}
                </div>
              </section>
            </div>
          )}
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
  const gradientId = "moshi-coin-gold-" + useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFF1A8" /><stop offset=".48" stopColor="#F7BE42" /><stop offset="1" stopColor="#B96B16" /></linearGradient></defs>
      <circle cx="12" cy="12" r="10" fill={"url(#" + gradientId + ")"} stroke="#FFE8A0" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="#9B5B17" strokeOpacity=".7" strokeWidth="1" />
      <path d="M7 16V8l5 5 5-5v8" fill="none" stroke="#8C4D12" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.2 8.1Q10 4.8 14.2 6.4" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
