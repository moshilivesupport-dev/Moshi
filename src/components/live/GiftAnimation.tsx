"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Volume2, VolumeX } from "lucide-react";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";
import Gift3DStage from "@/components/live/Gift3DStage";

interface GiftAnimationProps {
  gift: {
    id?: string;
    icon?: string | null;
    iconUrl?: string | null;
    animationUrl?: string | null;
    modelUrl?: string | null;
    animationType?: "none" | "banner" | "overlay" | "fullscreen" | null;
    presentationType?: "banner" | "overlay" | "fullscreen";
    name: string;
    senderName: string;
    senderAvatarUrl?: string | null;
    quantity?: number;
    price?: number;
    category?: string;
    animationTier?: string | null;
    animationDurationMs?: number | null;
    soundKey?: string | null;
    animationStyle?: string | null;
    updatedAt?: number;
  } | null;
  onComplete: () => void;
  stackIndex?: number;
}

function giftMotionHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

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

type LottiePlayer = { destroy: () => void };
declare global {
  interface Window {
    lottie?: { loadAnimation: (options: Record<string, unknown>) => LottiePlayer };
  }
}

function MoshiLottieBurst({ active, sourceUrl }: { active: boolean; sourceUrl?: string | null }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!active || !containerRef.current) return;
    let player: LottiePlayer | null = null;
    let cancelled = false;
    const animationData = {
      v: "5.12.2", fr: 30, ip: 0, op: 60, w: 420, h: 420, nm: "Moshi Elite Burst", ddd: 0, assets: [],
      layers: ["#F472B6", "#A78BFA", "#60A5FA", "#FDE68A"].map((color, index) => ({
        ddd: 0, ind: index + 1, ty: 4, nm: "Moshi ring " + index, sr: 1,
        ks: {
          o: { a: 1, k: [{ t: 0, s: [95] }, { t: 60, s: [0] }] },
          r: { a: 0, k: index * 22.5 },
          p: { a: 0, k: [210, 210, 0] },
          a: { a: 0, k: [0, 0, 0] },
          s: { a: 1, k: [{ t: 0, s: [10, 10, 100] }, { t: 18, s: [150 + index * 14, 150 + index * 14, 100] }, { t: 60, s: [220 + index * 18, 220 + index * 18, 100] }] }
        },
        ao: 0,
        shapes: [{ ty: "gr", it: [
          { d: 1, ty: "el", s: { a: 0, k: [150, 150] }, p: { a: 0, k: [0, 0] }, nm: "Ellipse" },
          { ty: "st", c: { a: 0, k: color === "#FDE68A" ? [0.99, 0.87, 0.48, 1] : color === "#F472B6" ? [0.96, 0.45, 0.71, 1] : color === "#A78BFA" ? [0.65, 0.55, 0.98, 1] : [0.38, 0.65, 0.98, 1] }, o: { a: 0, k: 90 }, w: { a: 0, k: 5 }, lc: 2, lj: 2, nm: "Stroke" },
          { ty: "tr", p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 }, sk: { a: 0, k: 0 }, sa: { a: 0, k: 0 } }
        ] }],
        ip: 0, op: 60, st: 0, bm: 0
      }))
    };
    const play = (data: unknown) => {
      if (cancelled || !window.lottie || !containerRef.current) return;
      player = window.lottie.loadAnimation({ container: containerRef.current, renderer: "svg", loop: false, autoplay: true, animationData: data });
    };
    const start = () => {
      if (sourceUrl) {
        void fetch(sourceUrl, { cache: "force-cache" })
          .then((response) => { if (!response.ok) throw new Error("Animation Lottie indisponible"); return response.json(); })
          .then((data) => play(data))
          .catch(() => play(animationData));
      } else {
        play(animationData);
      }
    };
    if (window.lottie) start();
    else {
      const existing = document.querySelector<HTMLScriptElement>('script[data-moshi-lottie="5.12.2"]');
      const script = existing || document.createElement("script");
      if (!existing) {
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js";
        script.async = true;
        script.dataset.moshiLottie = "5.12.2";
        document.head.appendChild(script);
      }
      script.addEventListener("load", start, { once: true });
      script.addEventListener("error", () => undefined, { once: true });
    }
    return () => { cancelled = true; player?.destroy(); if (containerRef.current) containerRef.current.replaceChildren(); };
  }, [active, sourceUrl]);
  return <div ref={containerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto h-[min(90vw,440px)] w-[min(90vw,440px)]" />;
}

export default function GiftAnimation({ gift, onComplete, stackIndex = 0 }: GiftAnimationProps) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const onCompleteRef = useRef(onComplete);
  const { settings } = useMoshiSettings();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [soundVolume, setSoundVolume] = useState(0.65);
  const reducedMotion = settings.reducedMotion || settings.dataSaver;

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    try {
      setSoundEnabled(window.localStorage.getItem("moshi-gift-sound") !== "off");
      const saved = Number(window.localStorage.getItem("moshi-gift-volume"));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) setSoundVolume(saved);
    } catch { setSoundEnabled(false); }
  }, []);

  const ensureAudio = useCallback(async () => {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
    if (audioContextRef.current.state === "suspended") await audioContextRef.current.resume();
    return audioContextRef.current;
  }, []);

  const price = Number(gift?.price || 0);
  const type = gift?.presentationType || gift?.animationType || "none";
  const configuredDuration = Number(gift?.animationDurationMs || 0);
  const fallbackDuration = type === "fullscreen" ? 6000 : type === "overlay" ? 2600 : 3000;
  const duration = Number.isFinite(configuredDuration) && configuredDuration > 0 ? Math.min(configuredDuration, 8000) : fallbackDuration;

  useEffect(() => {
    if (!gift) return;
    const timer = window.setTimeout(() => onCompleteRef.current(), duration);
    return () => window.clearTimeout(timer);
  }, [gift?.id, gift?.updatedAt, duration, reducedMotion]);

  useEffect(() => {
    if (!gift || type !== "fullscreen" || !soundEnabled || reducedMotion || soundVolume <= 0) return;
    let cancelled = false;
    void ensureAudio().then((context) => {
      if (!cancelled && context?.state === "running") playGiftSound(context, gift.soundKey || gift.category || "fantaisie", soundVolume);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [gift?.id, gift?.updatedAt, type, soundEnabled, soundVolume, ensureAudio, reducedMotion]);

  useEffect(() => () => { if (audioContextRef.current) void audioContextRef.current.close(); }, []);

  const toggleSound = async () => {
    const next = !soundEnabled;
    if (next && gift && type === "fullscreen") {
      try { await ensureAudio(); } catch { /* Audio remains disabled if the browser blocks playback. */ }
    }
    setSoundEnabled(next);
    try { window.localStorage.setItem("moshi-gift-sound", next ? "on" : "off"); } catch { /* session setting */ }
  };

  const senderInitial = gift?.senderName?.trim().charAt(0).toUpperCase() || "M";
  const image = gift?.iconUrl || "/icons/icon-192.png";
  const isElite = type === "fullscreen";
  const isPremium = type === "overlay";
  const particles = reducedMotion ? 0 : isElite ? 24 : isPremium ? 12 : 0;
  const choreographySeed = giftMotionHash(`${gift?.id || gift?.name || "gift"}:${gift?.animationStyle || gift?.animationTier || "standard"}`);
  const entranceSide = choreographySeed % 2 === 0 ? -1 : 1;
  const entranceLift = 28 + (choreographySeed % 34);
  const entranceTilt = (choreographySeed % 13) - 6;
  const entranceSpring = { type: "spring" as const, stiffness: 115 + (choreographySeed % 75), damping: 15 + (choreographySeed % 7), mass: 0.8 + (choreographySeed % 5) / 10 };

  return (
    <AnimatePresence>
      {gift && (
        <motion.div
          key={`${gift.id || `${gift.name}-${gift.senderName}`}-${gift.updatedAt || 0}`}
          data-gift-animation-style={gift.animationStyle || gift.animationTier || "standard"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion
            ? { opacity: 0 }
            : isElite
              ? { opacity: 0, scale: 0.92, y: -22 }
              : isPremium
                ? { opacity: 0, scale: 0.94, y: 28 }
                : { opacity: 0, x: entranceSide * -46, scale: 0.94 }}
          transition={{ duration: reducedMotion ? 0.16 : 0.34, ease: "easeInOut" }}
          className={isElite
            ? "pointer-events-none fixed inset-0 z-[95] flex items-center justify-center bg-black/55 backdrop-blur-[2px]"
            : isPremium
              ? "pointer-events-none fixed inset-x-0 bottom-0 z-[92] flex h-[52dvh] items-center justify-center bg-gradient-to-t from-black/55 via-black/10 to-transparent"
              : "pointer-events-none fixed left-2 z-[91] flex max-w-[min(86vw,340px)] items-center"}
          style={type === "banner" ? { bottom: `calc(26dvh + 74px + ${stackIndex * 48}px)` } : undefined}
        >
          {isElite && <MoshiLottieBurst active={!reducedMotion} sourceUrl={gift.animationUrl} />}
          {isElite ? (
            <motion.div initial={reducedMotion ? false : { scale: 0.62, y: entranceLift * 1.7, rotate: entranceTilt * 1.8, opacity: 0 }} animate={{ scale: 1, y: 0, rotate: 0, opacity: 1 }} exit={{ scale: 0.76, y: -entranceLift, rotate: -entranceTilt, opacity: 0 }} transition={entranceSpring} className="pointer-events-auto relative z-10 flex w-[min(88vw,390px)] flex-col items-center overflow-hidden rounded-[30px] border border-white/20 bg-gradient-to-br from-[#27123d]/95 via-[#17142e]/95 to-[#10233f]/95 px-6 py-6 text-center text-white shadow-[0_0_70px_rgba(168,85,247,.42)] backdrop-blur-2xl">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(236,72,153,.28),transparent_60%),radial-gradient(circle_at_100%_100%,rgba(59,130,246,.24),transparent_55%)]" />
              <div className="relative z-10 mb-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/30 py-1.5 pl-1.5 pr-4">
                {gift.senderAvatarUrl ? <img src={gift.senderAvatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-blue-500 text-xs font-black">{senderInitial}</span>}
                <span className="text-xs font-extrabold">{gift.senderName}</span>
              </div>
              {gift.modelUrl ? <div className="relative z-10 h-52 w-52"><Gift3DStage modelUrl={gift.modelUrl} giftName={gift.name} animationStyle={gift.animationStyle} animationTier={gift.animationTier} reducedMotion={reducedMotion} fallbackSrc={image} /></div> : <motion.img src={image} alt={gift.name} className="relative z-10 h-48 w-48 object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,.4)]" animate={reducedMotion ? undefined : { y: [0, -12, 0], scale: [1, 1.06, 1] }} transition={{ duration: 2.4, repeat: 2, ease: "easeInOut" }} />}
              <p className="relative z-10 mt-2 text-[10px] font-black uppercase tracking-[.22em] text-pink-200">Cadeau Moshi Élite</p>
              <p className="relative z-10 mt-1 max-w-full break-words text-[clamp(14px,4vw,20px)] font-black">{gift.senderName} a envoyé {gift.name}</p>
              {Number(gift.quantity || 1) > 1 && <p className="relative z-10 mt-1 text-sm font-black text-amber-200">×{Number(gift.quantity).toLocaleString("fr-FR")}</p>}
              <p className="relative z-10 mt-2 max-w-full break-words text-[clamp(9px,2.7vw,11px)] font-semibold tabular-nums text-white/65">{price.toLocaleString("fr-FR")} coins</p>
              <div className="pointer-events-auto relative z-20 mt-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/35 px-3 py-2">
                <button type="button" onClick={() => void toggleSound()} aria-label={soundEnabled ? "Désactiver le son des cadeaux" : "Activer le son des cadeaux"} className="text-white">{soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
                <input aria-label="Volume des sons de cadeaux" type="range" min="0" max="1" step="0.05" value={soundVolume} onChange={(event) => { const next = Number(event.target.value); setSoundVolume(next); try { window.localStorage.setItem("moshi-gift-volume", String(next)); } catch { /* local setting */ } }} className="w-24 accent-fuchsia-400" />
              </div>
              {!reducedMotion && <div className="pointer-events-none absolute inset-0 z-0">{Array.from({ length: particles }).map((_, index) => <motion.span key={index} className="absolute h-1.5 w-1.5 rounded-full bg-gradient-to-br from-pink-300 to-sky-300" style={{ left: `${(index * 37) % 96}%`, top: `${(index * 23) % 90}%` }} animate={{ y: [0, -30, 8], opacity: [0, 1, 0], scale: [0.5, 1.5, 0.3] }} transition={{ duration: 1.5 + (index % 4) * 0.2, repeat: 2, delay: (index % 8) * 0.08 }} />)}</div>}
            </motion.div>
          ) : isPremium ? (
            <>
              <motion.div initial={reducedMotion ? false : { x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }} className="absolute left-2 top-3 z-20 flex max-w-[min(86vw,340px)] items-center gap-2 rounded-full border border-white/15 bg-black/55 py-1.5 pl-1.5 pr-3 text-white shadow-lg backdrop-blur-xl">
                {gift.senderAvatarUrl ? <img src={gift.senderAvatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-blue-500 text-xs font-black">{senderInitial}</span>}
                <span className="min-w-0 break-words text-[clamp(9px,2.8vw,11px)] leading-tight"><strong className="font-extrabold">{gift.senderName}</strong><span className="text-white/80"> a envoyé {gift.name}</span></span>
                <img src={image} alt="" className="h-9 w-9 shrink-0 object-contain" />
                {Number(gift.quantity || 1) > 1 && <span className="shrink-0 text-xs font-black tabular-nums text-amber-200">×{Number(gift.quantity).toLocaleString("fr-FR")}</span>}
              </motion.div>
              <motion.div initial={reducedMotion ? false : { x: entranceSide * 54, y: entranceLift, scale: 0.72, rotate: entranceTilt, opacity: 0 }} animate={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }} exit={{ x: entranceSide * -38, y: -entranceLift / 2, scale: 0.88, opacity: 0 }} transition={entranceSpring} className="relative flex w-[min(84vw,340px)] flex-col items-center rounded-[26px] border border-white/20 bg-gradient-to-br from-[#29143f]/95 via-[#17142e]/95 to-[#11233b]/95 p-4 text-center text-white shadow-[0_0_45px_rgba(168,85,247,.32)] backdrop-blur-xl">
              {!reducedMotion && Array.from({ length: particles }).map((_, index) => <motion.span key={index} className="absolute h-1.5 w-1.5 rounded-full bg-gradient-to-br from-pink-300 to-sky-300" style={{ left: `${(index * 31) % 96}%`, top: `${(index * 19) % 88}%` }} animate={{ y: [0, -24, 8], opacity: [0, 1, 0] }} transition={{ duration: 1.3 + (index % 4) * 0.15, repeat: 1, delay: (index % 6) * 0.08 }} />)}
              <div className="relative z-10 mb-2 flex items-center gap-2">
                {gift.senderAvatarUrl ? <img src={gift.senderAvatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-blue-500 text-[10px] font-black">{senderInitial}</span>}
                <span className="text-[11px] font-bold text-white/80">{gift.senderName}</span>
              </div>
              {gift.modelUrl ? <div className="relative z-10 h-36 w-36"><Gift3DStage modelUrl={gift.modelUrl} giftName={gift.name} animationStyle={gift.animationStyle} animationTier={gift.animationTier} reducedMotion={reducedMotion} fallbackSrc={image} /></div> : <motion.img src={image} alt={gift.name} className="relative z-10 h-32 w-32 object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,.35)]" animate={reducedMotion ? undefined : { y: [0, -10, 0], rotate: [0, -3, 3, 0] }} transition={{ duration: 2.1, repeat: 1 }} />}
              <p className="relative z-10 mt-1 text-sm font-extrabold">{gift.name}</p>
              {Number(gift.quantity || 1) > 1 && <p className="relative z-10 text-xs font-black text-amber-200">×{Number(gift.quantity).toLocaleString("fr-FR")}</p>}
            </motion.div>
            </>
          ) : (
            <motion.div initial={reducedMotion ? false : { x: entranceSide * 64, opacity: 0, scale: 0.82, rotate: entranceTilt }} animate={{ x: 0, opacity: 1, scale: 1, rotate: 0 }} exit={{ x: entranceSide * -70, opacity: 0, scale: 0.9 }} transition={entranceSpring} className="flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-black/50 py-1.5 pl-1.5 pr-3 text-white shadow-lg backdrop-blur-xl">
              {gift.senderAvatarUrl ? <img src={gift.senderAvatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-blue-500 text-xs font-black">{senderInitial}</span>}
              <span className="min-w-0 break-words text-[clamp(9px,2.8vw,11px)] leading-tight"><strong className="font-extrabold">{gift.senderName}</strong><span className="text-white/80"> a envoyé {gift.name}</span></span>
              {gift.modelUrl ? <div className="h-11 w-11 shrink-0"><Gift3DStage modelUrl={gift.modelUrl} giftName={gift.name} animationStyle={gift.animationStyle} animationTier={gift.animationTier} reducedMotion={reducedMotion} fallbackSrc={image} /></div> : <img src={image} alt="" className="h-10 w-10 shrink-0 object-contain" />}
              {Number(gift.quantity || 1) > 1 && <motion.span key={gift.updatedAt || gift.quantity} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="shrink-0 text-xs font-black text-amber-200">×{Number(gift.quantity).toLocaleString("fr-FR")}</motion.span>}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
