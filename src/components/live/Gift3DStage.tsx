"use client";

import { createElement, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";

declare global {
  interface HTMLElementTagNameMap {
    "model-viewer": HTMLElement & {
      src?: string;
      autoplay?: boolean;
      cameraControls?: boolean;
      autoRotate?: boolean;
      exposure?: string;
      shadowIntensity?: string;
    };
  }
}

let modelViewerScript: Promise<void> | null = null;

function loadModelViewer(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (customElements.get("model-viewer")) return Promise.resolve();
  if (!modelViewerScript) {
    const pending = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-moshi-model-viewer="1.0.0"]');
      const script = existing || document.createElement("script");
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        void customElements.whenDefined("model-viewer").then(() => resolve(), reject);
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        reject(new Error("Chargement du moteur 3D impossible."));
      };

      if (customElements.get("model-viewer")) {
        resolve();
        return;
      }
      if (existing) {
        if (existing.dataset.loaded === "true") {
          finish();
        } else {
          existing.addEventListener("load", () => {
            existing.dataset.loaded = "true";
            finish();
          }, { once: true });
          existing.addEventListener("error", fail, { once: true });
        }
        return;
      }

      script.type = "module";
      script.src = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js";
      script.async = true;
      script.dataset.moshiModelViewer = "1.0.0";
      script.addEventListener("load", () => {
        script.dataset.loaded = "true";
        finish();
      }, { once: true });
      script.addEventListener("error", fail, { once: true });
      document.head.appendChild(script);
    });
    modelViewerScript = pending.catch((error) => {
      modelViewerScript = null;
      throw error;
    });
  }
  return modelViewerScript;
}

function hashText(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const motionProfiles = [
  { y: [0, -9, 0, 6, 0], rotateX: [0, 5, 0, -3, 0], rotateY: [0, -4, 0, 5, 0], scale: [1, 1.045, 1, 1.025, 1] },
  { y: [0, -5, -11, 0], rotateX: [0, -4, 2, 0], rotateY: [0, 7, -5, 0], scale: [1, 1.025, 1.055, 1] },
  { y: [0, 7, -6, 0], rotateX: [0, 3, -5, 0], rotateY: [0, -7, 4, 0], scale: [1, 1.04, 1.015, 1] },
  { y: [0, -12, 0], rotateX: [0, 7, 0], rotateY: [0, 8, 0], scale: [1, 1.06, 1] },
  { y: [0, -6, 3, 0], rotateX: [0, -6, 3, 0], rotateY: [0, 5, -8, 0], scale: [1, 1.03, 1.05, 1] },
];

export default function Gift3DStage({
  modelUrl,
  giftName,
  animationStyle,
  animationTier,
  reducedMotion = false,
  fallbackSrc,
  lazy = false,
}: {
  modelUrl: string;
  giftName: string;
  animationStyle?: string | null;
  animationTier?: string | null;
  reducedMotion?: boolean;
  fallbackSrc?: string;
  lazy?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const motionSeed = useMemo(() => hashText(`${giftName}:${animationStyle || animationTier || "moshi"}`), [giftName, animationStyle, animationTier]);
  const profile = motionProfiles[motionSeed % motionProfiles.length];
  const motionDuration = 2.35 + ((motionSeed >>> 4) % 10) / 10;
  const motionDelay = -((motionSeed >>> 8) % 12) / 10;

  useEffect(() => {
    let active = true;
    void loadModelViewer()
      .then(() => { if (active) setReady(true); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        {fallbackSrc && (
          <img
            src={fallbackSrc}
            alt={giftName}
            onError={(event) => { event.currentTarget.style.display = "none"; const fallback = event.currentTarget.nextElementSibling as HTMLElement | null; if (fallback) fallback.style.display = "inline"; }}
            className="h-full w-full object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,.35)]"
          />
        )}
        {!fallbackSrc ? (
          <div className="flex flex-col items-center gap-2 text-white/60">
            <Sparkles className="h-7 w-7 text-fuchsia-300" />
            <span className="text-[10px] font-semibold">Modèle 3D momentanément indisponible</span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-visible" style={{ perspective: "900px" }}>
      <div className="pointer-events-none absolute inset-[12%] rounded-full bg-[radial-gradient(ellipse_at_50%_55%,rgba(236,72,153,.28),transparent_48%),radial-gradient(ellipse_at_70%_65%,rgba(59,130,246,.24),transparent_55%)] blur-xl" />
      {!reducedMotion && (
        <>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[9%] rounded-full border border-fuchsia-200/20"
            animate={{ rotate: 360, scale: [0.96, 1.04, 0.96], opacity: [0.25, 0.65, 0.25] }}
            transition={{ rotate: { duration: 9 + (motionSeed % 5), repeat: Infinity, ease: "linear" }, scale: { duration: 3.4, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 3.4, repeat: Infinity, ease: "easeInOut" } }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[17%] rounded-full border border-sky-200/15"
            animate={{ rotate: -360, scale: [1.04, 0.94, 1.04], opacity: [0.15, 0.5, 0.15] }}
            transition={{ rotate: { duration: 13 + (motionSeed % 7), repeat: Infinity, ease: "linear" }, scale: { duration: 4.2, repeat: Infinity, ease: "easeInOut" }, opacity: { duration: 4.2, repeat: Infinity, ease: "easeInOut" } }}
          />
        </>
      )}
      <motion.div
        className="relative z-10 h-full w-full"
        style={{ transformStyle: "preserve-3d" }}
        animate={reducedMotion ? undefined : profile}
        transition={reducedMotion ? undefined : { duration: motionDuration, delay: motionDelay, repeat: Infinity, ease: "easeInOut" }}
      >
        {ready ? (
          createElement("model-viewer", {
            "aria-label": giftName,
            src: modelUrl,
            autoplay: !reducedMotion,
            "camera-controls": false,
            "auto-rotate": !reducedMotion,
            "rotation-per-second": `${14 + (motionSeed % 17)}deg`,
            "interaction-prompt": "none",
            "shadow-intensity": reducedMotion ? "0.7" : "1.35",
            exposure: "1.15",
            "environment-image": "neutral",
            "tone-mapping": "aces",
            "disable-zoom": true,
            "loading": lazy ? "lazy" : "eager",
            reveal: "auto",
            style: { width: "100%", height: "100%", background: "transparent", "--poster-color": "transparent" } as CSSProperties,
            onError: () => setFailed(true),
          })
        ) : (
          <div className="flex h-full items-center justify-center">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-fuchsia-300" />
          </div>
        )}
      </motion.div>
      {!reducedMotion && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 rounded-full bg-[linear-gradient(115deg,transparent_30%,rgba(255,255,255,.12)_48%,transparent_64%)]"
          animate={{ opacity: [0.12, 0.5, 0.12], rotate: [0, 5, 0] }}
          transition={{ duration: 3.2 + (motionSeed % 6) / 3, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
    </div>
  );
}
