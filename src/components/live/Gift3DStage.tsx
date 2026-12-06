"use client";

import { useEffect, useState } from "react";
import type { CSSProperties, HTMLAttributes } from "react";
import { Sparkles } from "lucide-react";

declare global {
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": HTMLAttributes<HTMLElement> & {
        src?: string; autoplay?: boolean; "camera-controls"?: boolean; "auto-rotate"?: boolean;
        "rotation-per-second"?: string; "interaction-prompt"?: string; "shadow-intensity"?: string;
        exposure?: string; "environment-image"?: string; "tone-mapping"?: string; "disable-zoom"?: boolean;
        onError?: () => void; style?: CSSProperties;
      };
    }
  }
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

function loadModelViewer() {
  if (typeof window === "undefined") return Promise.resolve();
  if (customElements.get("model-viewer")) return Promise.resolve();
  if (!modelViewerScript) {
    modelViewerScript = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-moshi-model-viewer="1.0.0"]');
      const script = existing || document.createElement("script");
      const finish = () => resolve();
      if (existing) {
        if (customElements.get("model-viewer")) finish();
        else existing.addEventListener("load", finish, { once: true });
        existing.addEventListener("error", () => reject(new Error("Chargement du moteur 3D impossible.")), { once: true });
        return;
      }
      script.type = "module";
      script.src = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js";
      script.async = true;
      script.dataset.moshiModelViewer = "1.0.0";
      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", () => reject(new Error("Chargement du moteur 3D impossible.")), { once: true });
      document.head.appendChild(script);
    });
  }
  return modelViewerScript;
}

export default function Gift3DStage({
  modelUrl,
  giftName,
  reducedMotion = false,
}: {
  modelUrl: string;
  giftName: string;
  reducedMotion?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void loadModelViewer()
      .then(() => { if (active) setReady(true); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  if (failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/60">
        <Sparkles className="h-7 w-7 text-fuchsia-300" />
        <span className="text-[10px] font-semibold">Modèle 3D momentanément indisponible</span>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(ellipse_at_50%_55%,rgba(236,72,153,.22),transparent_48%),radial-gradient(ellipse_at_70%_65%,rgba(59,130,246,.18),transparent_55%)] blur-xl" />
      {ready ? (
        <model-viewer
          aria-label={giftName}
          src={modelUrl}
          autoplay
          camera-controls={!reducedMotion}
          auto-rotate={!reducedMotion}
          rotation-per-second="22deg"
          interaction-prompt="none"
          shadow-intensity="1.2"
          exposure="1.15"
          environment-image="neutral"
          tone-mapping="aces"
          disable-zoom
          style={{ width: "100%", height: "100%", background: "transparent", "--poster-color": "transparent" } as CSSProperties}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full items-center justify-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-fuchsia-300" />
        </div>
      )}
      {!reducedMotion && <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_35%,rgba(255,255,255,.08)_48%,transparent_61%)] opacity-60" />}
    </div>
  );
}
