
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  X,
  Coins,
  Plus,
  Minus,
  Gift as GiftIcon,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface Gift {
  id: string;
  name: string;
  icon: string | null;
  price: number;
  category: string;
  animationTier?: string | null;
  animationDurationMs?: number | null;
  soundKey?: string | null;
  animationStyle?: string | null;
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
  { id: "animaux", label: "Animaux & poissons", icon: "🐾" },
  { id: "royal", label: "Royal & prestige", icon: "👑" },
  { id: "vehicules", label: "Voitures de luxe", icon: "🏎️" },
  { id: "nourriture", label: "Nourriture", icon: "🍰" },
  { id: "maisons", label: "Maisons & châteaux", icon: "🏰" },
  { id: "amour", label: "Amour & relations", icon: "❤️" },
  { id: "fin_annee", label: "Fin d’année", icon: "🎄" },
  { id: "ceremonies", label: "Cérémonies & événements", icon: "🎉" },
  { id: "nature", label: "Nature & paysages", icon: "🌺" },
  { id: "fantaisie", label: "Fantaisie", icon: "✨" },
  { id: "musique", label: "Musique & spectacle", icon: "🎵" },
] as const;

const COIN_TIERS = [
  { id: "populaire", label: "Populaire", icon: "🔥", min: 10, max: 100, range: "10–100 Coins" },
  { id: "premium", label: "Premium", icon: "💎", min: 200, max: 1_000, range: "200–1 000 Coins" },
  { id: "elite", label: "Élite", icon: "👑", min: 2_000, max: 10_000, range: "2 000–10 000 Coins" },
  { id: "legendaire", label: "Légendaire", icon: "🌟", min: 15_000, max: 50_000, range: "15 000–50 000 Coins" },
  { id: "mythique", label: "Mythique", icon: "🌌", min: 75_000, max: 500_000, range: "75 000–500 000 Coins" },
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

  const [gifts, setGifts] = useState<Gift[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [tier, setTier] = useState<(typeof COIN_TIERS)[number]["id"]>("populaire");
  const [selectedGift, setSelectedGift] = useState<Gift | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [recipients, setRecipients] = useState<GiftRecipient[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState("");

  const loadGifts = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    const { data, error } = await supabase
      .from("gifts")
      .select("id,name,icon,price,category,animation_tier,animation_duration_ms,sound_key,animation_style")
      .eq("is_active", true)
      .in("category", THEME_CATEGORIES.map((item) => item.id))
      .order("price", { ascending: true });

    if (error) {
      console.error("Chargement cadeaux:", error);
      setGifts([]);
      setLoadError(error.message || "Impossible de charger les cadeaux.");
      setLoading(false);
      return;
    }

    const normalized: Gift[] = (data || [])
      .filter((item) => item.id && item.name && Number(item.price) > 0)
      .map((item) => ({
        id: item.id,
        name: item.name,
        icon: item.icon || null,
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

  const activeTier = COIN_TIERS.find((item) => item.id === tier) || COIN_TIERS[0];
  const filteredGifts = gifts.filter(
    (gift) => gift.price >= activeTier.min && gift.price <= activeTier.max
  );

  const safeBalance = Math.max(0, Number(balance) || 0);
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

  const handleSend = async () => {
    if (!selectedGift || !canAfford || sending) return;

    try {
      setSending(true);

      await onSendGift(
        selectedGift,
        quantity,
        selectedRecipientId || undefined
      );

      setSelectedGift(null);
      setQuantity(1);
      onClose();
    } catch (error) {
      console.error("Erreur envoi cadeau:", error);
    } finally {
      setSending(false);
    }
  };

  const handleClose = () => {
    if (!sending) onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 230 }}
            className="fixed bottom-0 left-0 right-0 z-[70] flex max-h-[82dvh] flex-col overflow-hidden rounded-t-[30px] border border-white/10 bg-[#160D25] pb-safe"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="text-lg font-extrabold text-white">
                  Cadeaux Moshi
                </h2>
                <p className="text-xs text-white/45">
                  Fais plaisir à ton créateur préféré
                </p>
              </div>

              <button
                type="button"
                onClick={handleClose}
                disabled={sending}
                aria-label="Fermer"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white"
              >
                <X size={19} />
              </button>
            </div>

            {recipients.length > 1 && (
              <div className="border-b border-white/10 px-4 py-3">
                <p className="mb-2 text-xs font-bold text-white/60">Choisir le destinataire</p>
                <div className="flex items-start gap-4">
                  {recipients.map((recipient, index) => (
                    <button
                      key={recipient.id}
                      type="button"
                      onClick={() => setSelectedRecipientId(recipient.id)}
                      className="flex min-w-0 flex-1 flex-col items-center gap-1"
                      aria-pressed={selectedRecipientId === recipient.id}
                    >
                      <span className={cn(
                        "relative h-11 w-11 overflow-hidden rounded-full border-2 p-0.5 transition",
                        selectedRecipientId === recipient.id
                          ? index === 0 ? "border-fuchsia-300 shadow-[0_0_14px_rgba(217,70,239,.45)]" : "border-sky-300 shadow-[0_0_14px_rgba(56,189,248,.4)]"
                          : "border-white/15 opacity-65"
                      )}>
                        {recipient.avatarUrl ? (
                          <Image src={recipient.avatarUrl} alt="" width={44} height={44} unoptimized className="h-full w-full rounded-full object-cover" />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center rounded-full bg-white/10 text-xs font-black text-white">{recipient.label.charAt(0).toUpperCase()}</span>
                        )}
                      </span>
                      <span className={cn("max-w-full truncate text-[9px] font-bold", selectedRecipientId === recipient.id ? index === 0 ? "text-fuchsia-200" : "text-sky-200" : "text-white/55")}>{recipient.label}</span>
                      <span className="text-[8px] text-white/35">Streamer {index + 1}</span>
                    </button>
                  ))}
                  {Array.from({ length: Math.max(0, previewPlayerCount - recipients.length) }).map((_, index) => (
                    <div key={`pending-${index}`} className="flex min-w-0 flex-1 flex-col items-center gap-1 opacity-40">
                      <span className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-dashed bg-white/[0.03] text-lg text-white/60", recipients.length + index === 2 ? "border-violet-300/50" : "border-amber-300/50")}>+</span>
                      <span className="max-w-full truncate text-[9px] font-bold text-white/55">À connecter</span>
                      <span className="text-[8px] text-white/35">Streamer {recipients.length + index + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between bg-white/[0.04] px-5 py-3">
              <span className="text-sm text-white/60">
                Ton portefeuille
              </span>

              <div className="flex items-center gap-2 rounded-full bg-yellow-400/10 px-3 py-1.5">
                <Coins size={15} className="text-yellow-400" />
                <span className="font-bold text-yellow-400">
                  {safeBalance.toLocaleString("fr-FR")} coins
                </span>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto border-b border-white/10 px-4 py-3">
              {COIN_TIERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTier(item.id);
                    setSelectedGift(null);
                    setQuantity(1);
                  }}
                  aria-pressed={tier === item.id}
                  className={cn(
                    "flex shrink-0 flex-col items-center rounded-2xl px-4 py-2 text-xs font-bold transition",
                    tier === item.id
                      ? "moshi-gradient text-white shadow-lg"
                      : "bg-white/10 text-white/60"
                  )}
                >
                  <span>{item.icon} {item.label}</span>
                  <span className="mt-0.5 text-[9px] font-medium opacity-75">{item.range}</span>
                </button>
              ))}
            </div>

            <div className="min-h-[180px] flex-1 overflow-y-auto p-4">
              {loading ? (
                <div className="flex justify-center py-12">
                  <div className="h-8 w-8 animate-spin rounded-full border-2 border-white border-t-transparent" />
                </div>
              ) : loadError ? (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <GiftIcon size={35} className="text-white/30" />
                  <p className="max-w-[280px] text-sm text-red-400">
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadGifts()}
                    className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white"
                  >
                    <RefreshCw size={15} />
                    Réessayer
                  </button>
                </div>
              ) : filteredGifts.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-center">
                  <GiftIcon size={35} className="mb-3 text-white/30" />
                  <p className="text-sm text-white/60">
                    Aucun cadeau dans cette gamme de Coins.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {filteredGifts.map((gift) => (
                    <button
                      key={gift.id}
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        setSelectedGift(gift);
                        setQuantity(1);
                      }}
                      className={cn(
                        "flex min-w-0 flex-col items-center gap-1 rounded-2xl border p-2",
                        selectedGift?.id === gift.id
                          ? "border-pink-400 bg-pink-500/15"
                          : "border-white/5 bg-white/[0.04]"
                      )}
                    >
                      <span className="text-3xl">
                        {gift.icon || "🎁"}
                      </span>
                      <span className="w-full truncate text-center text-[10px] font-semibold text-white/90">
                        {gift.name}
                      </span>
                      <span className="text-[10px] font-bold text-yellow-400">
                        {gift.price.toLocaleString("fr-FR")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedGift && (
              <div className="border-t border-white/10 bg-[#10091B] p-4">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-4xl">
                      {selectedGift.icon || "🎁"}
                    </span>
                    <div>
                      <p className="font-bold text-white">
                        {selectedGift.name}
                      </p>
                      <p className="text-xs text-yellow-400">
                        {selectedGift.price.toLocaleString("fr-FR")} coins / unité
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-full bg-white/10 px-2 py-1">
                    <button
                      type="button"
                      disabled={sending || quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Diminuer la quantité"
                      className="text-white disabled:opacity-30"
                    >
                      <Minus size={16} />
                    </button>

                    <span className="w-5 text-center font-bold text-white">
                      {quantity}
                    </span>

                    <button
                      type="button"
                      disabled={sending || quantity >= maxQuantity}
                      onClick={() =>
                        setQuantity((q) => Math.min(maxQuantity, q + 1))
                      }
                      aria-label="Augmenter la quantité"
                      className="text-white disabled:opacity-30"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>

                {!canAfford && (
                  <p className="mb-2 text-xs text-red-400">
                    Solde insuffisant pour ce cadeau.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!canAfford || sending}
                  className="moshi-gradient flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-extrabold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sending ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Envoi en cours...
                    </>
                  ) : (
                    `Envoyer · ${totalPrice.toLocaleString("fr-FR")} coins`
                  )}
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
