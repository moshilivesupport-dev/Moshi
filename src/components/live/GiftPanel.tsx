"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  X,
  Plus,
  Gift as GiftIcon,
  RefreshCw,
  Check,
  Send,
  Flame,
  Star,
  Gem,
  Crown,
  PawPrint,
  Car,
  Utensils,
  Home,
  Heart,
  PartyPopper,
  Cake,
  Leaf,
  Sparkles,
  Music,
  LayoutGrid,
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
  { id: "animaux", label: "Animaux & poissons", short: "Animaux", Icon: PawPrint },
  { id: "royal", label: "Royal & prestige", short: "Royal", Icon: Crown },
  { id: "vehicules", label: "Voitures de luxe", short: "Véhicules", Icon: Car },
  { id: "nourriture", label: "Nourriture", short: "Nourriture", Icon: Utensils },
  { id: "maisons", label: "Maisons & châteaux", short: "Maisons", Icon: Home },
  { id: "amour", label: "Amour & relations", short: "Amour", Icon: Heart },
  { id: "fin_annee", label: "Fin d’année", short: "Fin d’année", Icon: PartyPopper },
  { id: "ceremonies", label: "Cérémonies & événements", short: "Cérémonies", Icon: Cake },
  { id: "nature", label: "Nature & paysages", short: "Nature", Icon: Leaf },
  { id: "fantaisie", label: "Fantaisie", short: "Fantaisie", Icon: Sparkles },
  { id: "musique", label: "Musique & spectacle", short: "Musique", Icon: Music },
] as const;

const TIER_ICONS: Record<string, typeof Flame> = {
  populaire: Flame,
  premium: Star,
  elite: Gem,
};

const QUANTITY_OPTIONS = [1, 10, 99] as const;

const MAX_GIFTS_PER_PRICE: Record<string, number> = {
  populaire: 3,
  premium: 6,
  elite: 5,
};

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

  // Limite par prix : 3 en Populaire, 6 en Premium, 5 en Élite.
  const filteredGifts = useMemo(() => {
    const limit = MAX_GIFTS_PER_PRICE[activeTierId];
    const countByPrice = new Map<number, number>();
    return gifts
      .filter((gift) => gift.coinTier === activeTierId)
      .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name, "fr"))
      .filter((gift) => {
        if (!limit) return true;
        const count = (countByPrice.get(gift.price) || 0) + 1;
        countByPrice.set(gift.price, count);
        return count <= limit;
      })
      .filter((gift) => selectedCategory === "tous" || gift.category === selectedCategory);
  }, [gifts, activeTierId, selectedCategory]);

  // Comme dans la maquette : un cadeau est toujours présélectionné dans la barre d'envoi.
  useEffect(() => {
    if (panelTab !== "catalog" || filteredGifts.length === 0) return;
    setSelectedGift((current) =>
      current && filteredGifts.some((gift) => gift.id === current.id)
        ? current
        : filteredGifts[0]
    );
  }, [filteredGifts, panelTab]);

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

  const canAfford =
    !!selectedGift &&
    totalPrice <= safeBalance;
  const missingCoins = Math.max(0, totalPrice - safeBalance);
  const requiredRechargeCoins = Math.max(minimumCoinPurchase, missingCoins);

  const openRecharge = () => {
    setRechargeRequiredCoins(selectedGift && !canAfford ? requiredRechargeCoins : minimumCoinPurchase);
    setRechargeOpen(true);
  };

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

  const startCombo = () => {
    setComboReady(true);
    setComboProgressKey((value) => value + 1);
    window.setTimeout(() => setComboReady(false), comboWindowMs);
  };

  const beginLongPress = (gift: Gift) => {
    if (gift.animationTier !== "banner" || selectedGift?.id !== gift.id) return;
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      startCombo();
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

  const chipBase = "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition active:scale-95";
  const chipActive = "moshi-gradient text-white shadow-[0_4px_18px_rgba(217,70,239,.35)]";
  const chipIdle = "border border-white/10 bg-white/[0.06] text-white/75";

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.button type="button" aria-label="Fermer les cadeaux" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={handleClose} className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-[2px]" />
          <motion.section
            role="dialog" aria-modal="true" aria-label="Catalogue cadeaux Moshi"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 260 }}
            style={{ backgroundImage: "radial-gradient(120% 38% at 100% 0%, rgba(168,85,247,.38), transparent 62%), radial-gradient(90% 30% at 0% 100%, rgba(236,72,153,.2), transparent 60%), linear-gradient(#120A20, #0A0612)" }}
            className="fixed inset-x-0 bottom-0 z-[70] flex h-[88dvh] max-h-[92dvh] min-h-[480px] flex-col overflow-hidden rounded-t-[32px] border border-white/10 shadow-[0_-18px_70px_rgba(0,0,0,.55)]"
          >
            {/* En-tête */}
            <div className="shrink-0 px-4 pb-2 pt-2" onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={(event) => closeBySwipe(event.changedTouches[0]?.clientY ?? 0)}>
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-fuchsia-300/30 bg-fuchsia-500/10 text-fuchsia-200"><GiftIcon size={20} /></span>
                    <h2 className="truncate text-[24px] font-extrabold leading-none tracking-tight text-white">Catalogue cadeaux</h2>
                  </div>
                  <p className="mt-2 text-[12.5px] leading-snug text-white/55">Envoyez des cadeaux en live et soutenez vos créateurs préférés ✨</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={openRecharge} aria-label="Recharger des coins" className="flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] pl-2.5 pr-2 text-white transition active:scale-95">
                    <MoshiCoin size={20} />
                    <span className="text-[14px] font-extrabold tabular-nums">{safeBalance.toLocaleString("fr-FR")}</span>
                    <Plus size={16} className="text-white/80" />
                  </button>
                  <button type="button" onClick={handleClose} disabled={sending} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-90"><X size={19} /></button>
                </div>
              </div>
            </div>

            {/* Destinataires (match) */}
            {recipients.length > 1 && (
              <div className="shrink-0 border-y border-white/10 px-4 py-2">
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

            {/* Onglets + catégories */}
            <div className="shrink-0 px-3 pb-2 pt-1">
              <div className="mb-2.5 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPanelTab("catalog")} aria-pressed={panelTab === "catalog"} className={cn("rounded-xl py-2 text-xs font-extrabold", panelTab === "catalog" ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/60")}>Cadeaux</button>
                <button type="button" onClick={() => setPanelTab("bag")} aria-pressed={panelTab === "bag"} className={cn("rounded-xl py-2 text-xs font-extrabold", panelTab === "bag" ? "moshi-gradient text-white" : "bg-white/[0.06] text-white/60")}>Mon sac ({activeBagItems.length})</button>
              </div>
              {panelTab === "catalog" && (
                <div className="space-y-2">
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5" aria-label="Gammes de coins">
                    {giftTiers.map((item) => {
                      const TierIcon = TIER_ICONS[item.id] || Star;
                      return (
                        <button key={item.id} type="button" title={`${item.priceMin.toLocaleString("fr-FR")} - ${item.priceMax.toLocaleString("fr-FR")} coins`} onClick={() => { setTier(item.id); setSelectedGift(null); setQuantity(1); setComboReady(false); }} aria-pressed={activeTierId === item.id} className={cn(chipBase, activeTierId === item.id ? chipActive : chipIdle)}>
                          <TierIcon size={16} />{item.name}
                        </button>
                      );
                    })}
                  </div>
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5" aria-label="Thèmes des cadeaux">
                    <button type="button" onClick={() => { setSelectedCategory("tous"); setSelectedGift(null); }} aria-pressed={selectedCategory === "tous"} className={cn(chipBase, selectedCategory === "tous" ? chipActive : chipIdle)}><LayoutGrid size={16} />Tous</button>
                    {THEME_CATEGORIES.map(({ id, short, Icon }) => (
                      <button key={id} type="button" onClick={() => { setSelectedCategory(id); setSelectedGift(null); }} aria-pressed={selectedCategory === id} className={cn(chipBase, selectedCategory === id ? chipActive : chipIdle)}><Icon size={16} />{short}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Contenu */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-1">
              {panelTab === "bag" ? (
                <div className="space-y-2">
                  {bagNotice && <p className="rounded-xl bg-white/[0.06] p-3 text-[11px] leading-relaxed text-white/65">{bagNotice}</p>}
                  {activeBagItems.length === 0 ? <div className="py-8 text-center text-xs text-white/55">Ton sac est vide pour le moment.</div> : activeBagItems.map((item) => {
                    const locked = new Date(item.unlock_at).getTime() > Date.now();
                    const hours = Math.max(1, Math.ceil((new Date(item.unlock_at).getTime() - bagNow) / 3600000));
                    const expiryHours = Math.max(1, Math.ceil((new Date(item.expires_at).getTime() - bagNow) / 3600000));
                    const expiryLabel = expiryHours >= 24 ? `Expire dans ${Math.ceil(expiryHours / 24)} j` : `Expire dans ${expiryHours} h`;
                    return <div key={item.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
                      <img src={item.icon_url || `/api/gifts/icons/${item.gift_id}`} alt={item.name} className="h-14 w-14 object-contain"/>
                      <div className="min-w-0 flex-1"><p className="text-sm font-extrabold text-white">{item.name}</p><p className="text-[11px] text-white/45">{locked ? `Disponible dans environ ${hours} h` : expiryLabel}</p></div>
                      <button disabled={locked || bagSendingId===item.id} onClick={() => void sendBagGift(item)} className="rounded-full bg-gradient-to-r from-fuchsia-500 to-sky-500 px-4 py-2 text-[11px] font-extrabold text-white disabled:opacity-40">{bagSendingId===item.id ? "…" : locked ? "Bientôt" : "Envoyer"}</button>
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
                <div className="grid grid-cols-3 gap-2.5">
                  {filteredGifts.map((gift) => {
                    const selected = selectedGift?.id === gift.id;
                    return (
                      <motion.div key={gift.id} layout className={cn("relative min-w-0 rounded-[20px] border transition", selected ? "border-fuchsia-400/80 bg-gradient-to-b from-fuchsia-500/25 via-violet-500/10 to-sky-500/10 shadow-[0_0_22px_rgba(217,70,239,.35)]" : "border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02]")}>
                        {selected && <span className="moshi-gradient absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full text-white shadow-md"><Check size={14} strokeWidth={3} /></span>}
                        <button type="button" disabled={sending} onPointerDown={() => beginLongPress(gift)} onPointerUp={clearLongPress} onPointerCancel={clearLongPress} onPointerLeave={clearLongPress} onClick={() => {
                          if (selected) {
                            if (gift.animationTier === "banner") startCombo();
                            return;
                          }
                          setSelectedGift(gift); setQuantity(1); setComboReady(false);
                        }} aria-pressed={selected} className="flex w-full min-w-0 flex-col items-center gap-1 px-1.5 pb-3 pt-3">
                          <motion.span animate={selected ? { rotate: [0, 3, -3, 0], scale: [1, 1.05, 1] } : { rotate: 0, scale: 1 }} transition={selected ? { duration: Math.max(comboWindowMs, 1200) / 1000, repeat: Infinity, ease: "easeInOut" } : { duration: Math.max(comboPressMs, 150) / 1000 }} className="flex h-[84px] w-full items-center justify-center">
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
                                className="h-[80px] w-[80px] object-contain drop-shadow-[0_8px_12px_rgba(0,0,0,.4)]"
                              />
                            )}
                          </motion.span>
                          <span className="line-clamp-1 w-full break-words text-center text-[13px] font-bold leading-tight text-white">{gift.name}</span>
                          <span className="flex items-center justify-center gap-1 text-[14px] font-bold tabular-nums text-white/95"><MoshiCoin size={16} /> {gift.price.toLocaleString("fr-FR")}</span>
                        </button>
                      </motion.div>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>

            {/* Barre d'envoi */}
            {panelTab === "catalog" && selectedGift && (
              <div className="relative shrink-0 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2">
                {comboReady && selectedGift.animationTier === "banner" && canAfford && (
                  <button key={comboProgressKey} type="button" aria-label="Renvoyer le cadeau en combo" disabled={sending} onClick={() => void handleSend(true)} className="absolute -top-12 right-5 z-10 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 via-violet-500 to-sky-400 text-[10px] font-black text-white shadow-[0_0_20px_rgba(217,70,239,.55)]">
                    <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full -rotate-90"><circle cx="24" cy="24" r="21" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="2.5" /><motion.circle cx="24" cy="24" r="21" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="132" initial={{ strokeDashoffset: 0 }} animate={{ strokeDashoffset: 132 }} transition={{ duration: Math.max(comboWindowMs, 1) / 1000, ease: "linear" }} /></svg>
                    COMBO
                  </button>
                )}
                <div className="flex items-center gap-3 rounded-[26px] border border-fuchsia-300/25 bg-gradient-to-r from-fuchsia-500/20 via-violet-500/15 to-sky-500/15 p-2.5 shadow-[0_0_28px_rgba(168,85,247,.25)] backdrop-blur">
                  <img src={selectedGift.iconUrl} alt="" draggable={false} className="h-[58px] w-[58px] shrink-0 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,.4)]" />
                  <div className="h-12 w-px shrink-0 bg-white/15" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-extrabold leading-tight text-white">{selectedGift.name}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <span className="flex items-center gap-1 text-[16px] font-extrabold tabular-nums text-white"><MoshiCoin size={20} />{totalPrice.toLocaleString("fr-FR")}</span>
                      <div className="flex items-center rounded-full border border-white/15 bg-black/25 p-0.5" role="group" aria-label="Quantité">
                        {QUANTITY_OPTIONS.map((option) => (
                          <button key={option} type="button" disabled={sending} onClick={() => setQuantity(option)} aria-pressed={quantity === option} className={cn("rounded-full px-2.5 py-1 text-[12px] font-bold transition", quantity === option ? "moshi-gradient text-white" : "text-white/75")}>x{option}</button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <button type="button" disabled={sending} onClick={() => { if (canAfford) void handleSend(); else { setRechargeRequiredCoins(requiredRechargeCoins); setRechargeOpen(true); } }} className="moshi-gradient flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[15px] font-extrabold text-white shadow-[0_6px_20px_rgba(217,70,239,.45)] transition active:scale-95 disabled:opacity-50">
                    {sending ? "Envoi…" : canAfford ? <><Send size={17} />Envoyer</> : <><Plus size={17} />Recharger</>}
                  </button>
                </div>
                {!canAfford && <p className="mt-1.5 text-center text-[11px] font-semibold text-rose-300">Il te manque {missingCoins.toLocaleString("fr-FR")} coins</p>}
              </div>
            )}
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