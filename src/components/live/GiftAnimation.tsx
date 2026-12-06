"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";
import Gift3DStage from "@/components/live/Gift3DStage";

interface GiftAnimationProps {
  gift: {
    id?: string;
    icon?: string | null;
    iconUrl?: string | null;
    animationUrl?: string | null;
    modelUrl?: string | null;
    soundUrl?: string | null;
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

function GiftImage({ src, fallback, alt = "", className = "" }: { src: string; fallback: string; alt?: string; className?: string }) {
  const [currentSrc, setCurrentSrc] = useState(src || fallback);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setCurrentSrc(src || fallback); setFailed(false); }, [src, fallback]);
  if (failed) return null;
  return <img src={currentSrc} alt={alt} className={className} onError={() => {
    if (currentSrc !== fallback) setCurrentSrc(fallback);
    else setFailed(true);
  }} />;
}

type LottiePlayer = { destroy: () => void };
declare global {
  interface Window {
    lottie?: { loadAnimation: (options: Record<string, unknown>) => LottiePlayer };
  }
}

function GiftLottie({ url, src, fallback }: { url: string; src: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let player: LottiePlayer | null = null;
    let cancelled = false;
    let script: HTMLScriptElement | null = null;
    const start = () => {
      if (cancelled) return;
      if (!window.lottie || !host.current) { setFailed(true); return; }
      void fetch(url, { cache: "force-cache" })
        .then((response) => { if (!response.ok) throw new Error("Lottie indisponible"); return response.json(); })
        .then((animationData) => {
          if (!cancelled && window.lottie && host.current) player = window.lottie.loadAnimation({ container: host.current, renderer: "svg", loop: false, autoplay: true, animationData });
        })
        .catch(() => { if (!cancelled) setFailed(true); });
    };
    const onLoad = () => start();
    const onError = () => { if (!cancelled) setFailed(true); };
    if (window.lottie) start();
    else {
      script = document.querySelector<HTMLScriptElement>('script[data-moshi-lottie="5.12.2"]');
      if (script) {
        if (script.dataset.loaded === "true") start();
        else {
          script.addEventListener("load", onLoad);
          script.addEventListener("error", onError);
        }
      } else {
        script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js";
        script.async = true;
        script.dataset.moshiLottie = "5.12.2";
        script.addEventListener("load", () => { script!.dataset.loaded = "true"; onLoad(); }, { once: true });
        script.addEventListener("error", onError, { once: true });
        document.head.appendChild(script);
      }
    }
    return () => {
      cancelled = true;
      player?.destroy();
      host.current?.replaceChildren();
      script?.removeEventListener("load", onLoad);
      script?.removeEventListener("error", onError);
    };
  }, [url]);
  if (failed) return <GiftImage src={src} fallback={fallback} className="h-full w-full object-contain" />;
  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto h-full w-full" />;
}

function GiftVideo({ url, src, fallback }: { url: string; src: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <GiftImage src={src} fallback={fallback} className="h-full w-full object-contain" />;
  return <video src={url} autoPlay muted playsInline onError={() => setFailed(true)} className="h-full w-full object-contain" />;
}

function GiftVisual({ gift, reducedMotion, elite }: { gift: NonNullable<GiftAnimationProps["gift"]>; reducedMotion: boolean; elite: boolean }) {
  const url = gift.animationUrl || "";
  const video = /\.(mp4|webm|mov)(\?|$)/i.test(url);
  const fallback = "/api/gifts/icons/" + (gift.id || "gift");
  const imageSrc = gift.iconUrl || fallback;
  if (reducedMotion) return <GiftImage src={imageSrc} fallback={fallback} className="h-full w-full object-contain" />;
  if (elite && gift.modelUrl) return <Gift3DStage modelUrl={gift.modelUrl} giftName={gift.name} animationStyle={gift.animationStyle} animationTier="fullscreen" fallbackSrc={imageSrc} />;
  if (url && video) return <GiftVideo url={url} src={imageSrc} fallback={fallback} />;
  if (url) return <GiftLottie url={url} src={imageSrc} fallback={fallback} />;
  return <motion.div className="h-full w-full" animate={{ y: [0, -14, 0], scale: [0.92, 1.08, 0.92], filter: ["drop-shadow(0 0 8px rgba(236,72,153,.2))", "drop-shadow(0 0 28px rgba(168,85,247,.8))", "drop-shadow(0 0 12px rgba(59,130,246,.3))"] }} transition={{ duration: 1.8, repeat: 2, ease: "easeInOut" }}><GiftImage src={imageSrc} fallback={fallback} className="h-full w-full object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,.38)]" /></motion.div>;
}

export default function GiftAnimation({ gift, onComplete, stackIndex = 0 }: GiftAnimationProps) {
  const onCompleteRef = useRef(onComplete);
  const { settings } = useMoshiSettings();
  const reducedMotion = settings.reducedMotion || settings.dataSaver;
  const type = gift?.presentationType || gift?.animationType || "banner";
  const elite = type === "fullscreen";
  const premium = type === "overlay";
  const defaultDuration = elite ? 6500 : premium ? 2600 : 5000;
  const minimumDuration = elite ? 4000 : premium ? 2000 : 3500;
  const maximumDuration = elite ? 8000 : premium ? 3000 : 6000;
  const requestedDuration = Number(gift?.animationDurationMs);
  const duration = Number.isFinite(requestedDuration) && requestedDuration > 0
    ? Math.min(maximumDuration, Math.max(minimumDuration, requestedDuration))
    : defaultDuration;
  const key = String(gift?.id || gift?.name || "gift") + "-" + String(gift?.updatedAt || 0);

  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => {
    if (!gift) return;
    const timer = window.setTimeout(() => onCompleteRef.current(), duration);
    return () => window.clearTimeout(timer);
  }, [key, duration]);

  useEffect(() => {
    if (!gift?.soundUrl || reducedMotion) return;
    const audio = new Audio(gift.soundUrl);
    audio.volume = 1;
    void audio.play().catch(() => undefined);
    return () => { audio.pause(); audio.currentTime = 0; };
  }, [key, gift?.soundUrl, reducedMotion]);

  if (!gift) return null;
  const count = Math.max(1, Number(gift.quantity || 1));
  const avatar = gift.senderAvatarUrl;
  const initial = gift.senderName.trim().charAt(0).toUpperCase() || "M";
  const image = gift.iconUrl || ("/api/gifts/icons/" + (gift.id || "gift"));

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={key}
        data-gift-animation={type}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0.12 : 0.28 }}
        className={elite
          ? "pointer-events-none fixed inset-0 z-[95] flex items-center justify-center overflow-hidden"
          : premium
            ? "pointer-events-none fixed inset-x-0 bottom-0 z-[92] flex h-[52dvh] items-center justify-center overflow-hidden"
            : "pointer-events-none fixed left-2 z-[91] flex max-w-[min(88vw,350px)] items-center"}
        style={type === "banner" ? { bottom: "calc(26dvh + 70px + " + (stackIndex * 48) + "px)" } : undefined}
      >
        {elite && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_55%,rgba(168,85,247,.22),transparent_52%),radial-gradient(ellipse_at_30%_70%,rgba(236,72,153,.16),transparent_48%),radial-gradient(ellipse_at_75%_35%,rgba(59,130,246,.16),transparent_48%)]" />}
        {premium && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-full bg-[radial-gradient(ellipse_at_50%_70%,rgba(168,85,247,.2),transparent_55%)]" />}
        {(elite || premium) && <div className="absolute left-3 right-3 top-3 z-30 flex justify-center">
          <div className="flex max-w-full items-center gap-2 rounded-full bg-black/25 px-2.5 py-1.5 text-white">
            {avatar ? <img src={avatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 via-violet-500 to-sky-500 text-[10px] font-black">{initial}</span>}
            <span className="truncate text-[11px]"><strong className="font-extrabold">{gift.senderName}</strong> a envoyé {gift.name}</span>
            {count > 1 && <span className="shrink-0 text-xs font-black">×{count}</span>}
          </div>
        </div>}
        {elite ? (
          <motion.div initial={reducedMotion ? false : { scale: 0.55, y: 100 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8, y: -50 }} className="relative z-10 h-[min(76vw,62dvh)] w-[min(76vw,62dvh)]">
            {!gift.animationUrl && !gift.modelUrl && !reducedMotion && Array.from({ length: 18 }).map((_, i) => <motion.span key={i} className="absolute h-1.5 w-1.5 rounded-full bg-gradient-to-r from-pink-300 via-violet-300 to-sky-300" style={{ left: ((i * 37) % 95) + "%", top: ((i * 23) % 95) + "%" }} animate={{ x: [0, (i % 2 ? 1 : -1) * 42], y: [0, -60, 12], opacity: [0, 1, 0], scale: [0.4, 1.5, 0.2] }} transition={{ duration: 1.8 + (i % 4) * 0.2, repeat: 2, delay: (i % 7) * 0.06 }} />)}
            <GiftVisual gift={gift} reducedMotion={reducedMotion} elite />
          </motion.div>
        ) : premium ? (
          <motion.div initial={reducedMotion ? false : { y: 80, scale: 0.7, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 50, scale: 0.9, opacity: 0 }} className="relative h-[min(70vw,38dvh)] w-[min(70vw,38dvh)]">
            {!gift.animationUrl && !reducedMotion && Array.from({ length: 10 }).map((_, i) => <motion.span key={i} className="absolute h-1.5 w-1.5 rounded-full bg-gradient-to-r from-pink-300 to-sky-300" style={{ left: ((i * 29) % 96) + "%", top: ((i * 31) % 96) + "%" }} animate={{ y: [0, -35, 8], opacity: [0, 1, 0] }} transition={{ duration: 1.4, repeat: 1, delay: i * 0.07 }} />)}
            <GiftVisual gift={gift} reducedMotion={reducedMotion} elite={false} />
          </motion.div>
        ) : (
          <motion.div initial={reducedMotion ? false : { x: -90, opacity: 0, scale: 0.88 }} animate={{ x: 0, opacity: 1, scale: 1 }} exit={{ x: -100, opacity: 0, scale: 0.92 }} transition={{ type: "spring", stiffness: 220, damping: 22 }} className="relative flex min-h-[46px] items-center gap-2 rounded-full border border-white/10 bg-black/35 py-1 pl-1.5 pr-0 text-white shadow-lg backdrop-blur-md">
            {avatar ? <img src={avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 via-violet-500 to-sky-500 text-xs font-black">{initial}</span>}
            <span className="flex min-w-0 flex-col pr-1 leading-tight"><strong className="max-w-[155px] truncate text-[11px] font-extrabold">{gift.senderName}</strong><span className="max-w-[155px] truncate text-[9px] text-white/75">a envoyé {gift.name}</span></span>
            <GiftImage src={image} fallback={"/api/gifts/icons/" + (gift.id || "gift")} className="relative -mr-3 h-[52px] w-[52px] shrink-0 object-contain drop-shadow-[0_5px_12px_rgba(0,0,0,.4)]" />
            <motion.strong key={count} initial={reducedMotion ? false : { scale: 1.65, y: -4 }} animate={{ scale: 1, y: 0 }} className="relative z-10 -ml-1 min-w-[42px] pr-3 text-center text-[22px] font-black italic text-transparent [background:linear-gradient(110deg,#fb71b8,#a78bfa,#60a5fa)] bg-clip-text">×{count}</motion.strong>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
