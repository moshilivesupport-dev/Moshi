"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Volume2, VolumeX } from "lucide-react";

interface GiftAnimationProps {
  gift: {
    id?: string;
    icon: string;
    name: string;
    senderName: string;
    quantity?: number;
    price?: number;
    category?: string;
    animationTier?: string | null;
    animationDurationMs?: number | null;
    soundKey?: string | null;
    animationStyle?: string | null;
  } | null;
  onComplete: () => void;
}

const THEME_MARKS: Record<string, string> = {
  animaux: "🐾",
  royal: "👑",
  vehicules: "🏎️",
  nourriture: "🍰",
  maisons: "🏰",
  amour: "❤️",
  fin_annee: "🎄",
  ceremonies: "🎉",
  nature: "🌺",
  fantaisie: "✨",
  musique: "🎵",
};

const SOUND_NOTES: Record<string, number[]> = {
  animaux: [440, 587, 494],
  royal: [392, 523, 659, 784],
  vehicules: [130, 196, 261],
  nourriture: [523, 659, 784],
  maisons: [220, 330, 440],
  amour: [523, 659, 784, 659],
  fin_annee: [659, 784, 988, 1175],
  ceremonies: [440, 554, 659, 880],
  nature: [392, 494, 587],
  fantaisie: [392, 587, 784, 988],
  musique: [440, 554, 659, 880],
};

function playGiftSound(context: AudioContext, category: string, volume = 1) {
  const notes = SOUND_NOTES[category] || SOUND_NOTES.fantaisie;
  const now = context.currentTime;

  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = now + index * 0.13;
    oscillator.type = category === "vehicules" ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.075 * Math.max(0, Math.min(1, volume)), start + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.2);
  });
}

export default function GiftAnimation({ gift, onComplete }: GiftAnimationProps) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const onCompleteRef = useRef(onComplete);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundVolume, setSoundVolume] = useState(0.65);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    try {
      setSoundEnabled(window.localStorage.getItem("moshi-gift-sound") === "on");
      const savedVolume = Number(window.localStorage.getItem("moshi-gift-volume"));
      if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1) setSoundVolume(savedVolume);
    } catch {
      setSoundEnabled(false);
    }
  }, []);

  const ensureAudio = useCallback(async () => {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
    if (audioContextRef.current.state === "suspended") {
      await audioContextRef.current.resume();
    }
    return audioContextRef.current;
  }, []);

  useEffect(() => {
    if (!gift) return;
    const duration = Math.max(2000, Math.min(22000, gift.animationDurationMs || 5200));
    const timer = window.setTimeout(() => onCompleteRef.current(), duration);
    return () => window.clearTimeout(timer);
  }, [gift?.id, gift?.animationDurationMs]);

  useEffect(() => {
    if (!gift || !soundEnabled) return;
    let cancelled = false;
    void ensureAudio().then((context) => {
      if (!cancelled && context?.state === "running") {
        playGiftSound(context, gift.soundKey || gift.category || "fantaisie", soundVolume);
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [gift?.id, soundEnabled, soundVolume, ensureAudio]);

  useEffect(() => () => {
    if (audioContextRef.current) void audioContextRef.current.close();
  }, []);

  const toggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem("moshi-gift-sound", next ? "on" : "off");
    } catch {
      // Le réglage reste valable pour la session même si le stockage est indisponible.
    }
    if (next && gift) {
      const context = await ensureAudio();
      if (context) playGiftSound(context, gift.soundKey || gift.category || "fantaisie", soundVolume);
    }
  };

  const giftPrice = Number(gift?.price || 0);
  const isMythic = gift?.animationTier === "mythique" || giftPrice >= 350000;
  const isLegendary = gift?.animationTier === "legendaire" || giftPrice >= 150000;
  const isEpic = giftPrice >= 100000;
  const particleCount = isMythic ? 32 : isLegendary ? 26 : isEpic ? 18 : 0;
  const durationSeconds = Math.round((gift?.animationDurationMs || 5200) / 1000);
  const themeMark = THEME_MARKS[gift?.category || ""] || "✨";

  return (
    <AnimatePresence>
      {gift && (
        <motion.div
          key={gift.id || `${gift.name}-${gift.senderName}`}
          data-gift-animation-style={gift.animationStyle || gift.animationTier || "standard"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={`pointer-events-none fixed z-[90] flex items-center justify-center ${isEpic ? "inset-0 bg-black/10" : "bottom-[calc(76px+30dvh)] left-3 right-3"}`}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.72 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 150, damping: 16 }}
            className={`relative flex max-w-[min(92vw,420px)] flex-col items-center overflow-hidden rounded-[28px] border border-white/20 bg-gradient-to-br from-[#25113c]/95 via-[#17152f]/95 to-[#101d39]/95 px-6 py-5 text-center text-white shadow-[0_0_55px_rgba(168,85,247,.32)] backdrop-blur-xl ${isEpic ? "w-[min(88vw,430px)]" : "w-full flex-row gap-3 px-3 py-3 text-left"}`}
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(236,72,153,.28),transparent_60%),radial-gradient(circle_at_100%_100%,rgba(59,130,246,.24),transparent_55%)]" />
            {isEpic && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {Array.from({ length: particleCount }).map((_, index) => (
                  <motion.span
                    key={index}
                    className="absolute text-sm text-white/80"
                    style={{ left: `${(index * 37) % 96}%`, top: `${(index * 23) % 90}%` }}
                    animate={{ y: [0, -22, 8], opacity: [0, 1, 0], scale: [0.5, 1.3, 0.4] }}
                    transition={{ duration: (isMythic ? 1.35 : isLegendary ? 1.55 : 1.8) + (index % 4) * 0.25, repeat: 2, delay: (index % 8) * 0.09 }}
                  >✦</motion.span>
                ))}
              </div>
            )}
            <motion.div
              animate={isEpic
                ? { scale: [1, 1.18, 1], rotate: [0, -5, 5, 0], y: [0, -8, 0] }
                : { rotate: [0, -8, 8, 0], scale: [1, 1.12, 1] }}
              transition={{ duration: isEpic ? 2.4 : 1.1, repeat: Math.max(1, Math.floor(durationSeconds / 2)) }}
              className={`relative z-10 flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 via-fuchsia-500 to-sky-400 shadow-[0_0_32px_rgba(217,70,239,.4)] ${isEpic ? "mb-3 h-28 w-28 text-7xl" : "h-12 w-12 text-3xl"}`}
            >
              {gift.icon}
            </motion.div>
            <div className={`relative z-10 min-w-0 ${isEpic ? "w-full" : "flex-1"}`}>
              <p className="text-[9px] font-black uppercase tracking-[0.2em] text-pink-200">
                {themeMark} Cadeau Moshi · {gift.animationTier || "Moshi"}
              </p>
              <p className={`font-extrabold ${isEpic ? "mt-2 text-xl" : "truncate text-xs"}`}>
                {gift.senderName} a envoyé {gift.name}
              </p>
              {(gift.quantity ?? 1) > 1 && (
                <p className="mt-1 text-xs font-black text-amber-200">× {gift.quantity}</p>
              )}
              {isEpic && (
                <p className="mt-2 text-[10px] font-semibold text-white/60">
                  {Number(gift.price || 0).toLocaleString("fr-FR")} Coins · Spectacle spécial Moshi
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void toggleSound()}
              aria-label={soundEnabled ? "Désactiver le son des cadeaux" : "Activer le son des cadeaux"}
              className="pointer-events-auto absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white"
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <div className="pointer-events-auto absolute right-11 top-2 z-20 flex h-8 w-24 items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2" aria-label="Volume des sons de cadeaux">
              <Volume2 size={12} className="shrink-0 text-white/70" />
              <input
                aria-label="Volume des sons de cadeaux"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={soundVolume}
                onChange={(event) => {
                  const nextVolume = Number(event.target.value);
                  setSoundVolume(nextVolume);
                  try { window.localStorage.setItem("moshi-gift-volume", String(nextVolume)); } catch { /* réglage local à la session */ }
                }}
                className="h-1 min-w-0 flex-1 accent-fuchsia-400"
              />
            </div>
            {isEpic && (
              <motion.div
                className="relative z-10 mt-3 h-1 w-full overflow-hidden rounded-full bg-white/15"
                initial={{ opacity: 0.6 }}
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ duration: 1.1, repeat: Math.max(1, Math.floor(durationSeconds / 2)) }}
              >
                <div className="h-full w-full bg-gradient-to-r from-pink-400 via-violet-400 to-sky-400" />
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
