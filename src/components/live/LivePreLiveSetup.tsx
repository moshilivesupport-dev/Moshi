"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Check,
  ChevronRight,
  Globe,
  ImagePlus,
  Loader2,
  MessageCircle,
  Package,
  Palette,
  Radio,
  Settings,
  Sparkles,
  SwitchCamera,
  Tag,
  Users,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  LIVE_CATEGORIES,
  LIVE_FILTERS,
  SLOW_MODE_OPTIONS,
  buildFilterCss,
  type CommentPermission,
  type LiveAudience,
  type LiveSetupConfig,
} from "@/lib/live/liveSettings";

export type SetupProduct = {
  id: string;
  title: string;
  priceLabel: string;
  stock: number;
  imageUrl: string | null;
};

type Props = {
  mode: "simple" | "vendeur";
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  products: SetupProduct[];
  selectedProduct: string | null;
  onSelectProduct: (id: string | null) => void;
  error: string;
  starting: boolean;
  onStart: (config: LiveSetupConfig) => void | Promise<void>;
  onCancel: () => void;
};

type Panel = "filters" | "beauty" | "category" | "audience" | "settings" | "cover" | "products" | null;

const chip = (active: boolean) =>
  cn(
    "shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition active:scale-95",
    active ? "bg-moshi-gradient text-white" : "bg-white/12 text-white/80"
  );

const AUDIENCE_LABEL: Record<LiveAudience, string> = { everyone: "Tout le monde", followers: "Abonnés" };

/**
 * Écran « avant le live », disposition TikTok LIVE :
 * caméra plein écran, colonne d'outils à droite (Retourner, Améliorer, Filtres, Couverture, Réglages),
 * carte titre en haut (couverture + titre + audience + catégorie), gros bouton de lancement en bas.
 * La caméra est libérée avant onStart pour que LiveKit puisse la reprendre.
 */
export default function LivePreLiveSetup({
  mode,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  products,
  selectedProduct,
  onSelectProduct,
  error,
  starting,
  onStart,
  onCancel,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);

  const [filterId, setFilterId] = useState("none");
  const [beauty, setBeauty] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [audience, setAudience] = useState<LiveAudience>("everyone");
  const [commentPermission, setCommentPermission] = useState<CommentPermission>("everyone");
  const [slowModeSeconds, setSlowModeSeconds] = useState(0);
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCameraReady(false);
    setCameraError("");
    stopCamera();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("La caméra n’est pas disponible sur cet appareil.");
      return;
    }

    const openCamera = async () => {
      let stream: MediaStream | null = null;
      try {
        // Les contraintes « ideal » évitent les échecs sur certains iPhone
        // lorsque le navigateur ne propose pas exactement la caméra demandée.
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
        } catch (firstError) {
          console.warn("Ouverture caméra avec contraintes réduites :", firstError);
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) throw new Error("Aperçu vidéo indisponible.");
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await video.play();

        if (!cancelled) setCameraReady(true);
      } catch (cause) {
        stream?.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        console.error("Aperçu caméra :", cause);
        if (!cancelled) {
          const errorName = cause instanceof DOMException ? cause.name : "";
          const message =
            errorName === "NotAllowedError" || errorName === "SecurityError"
              ? "Autorise l’accès à la caméra dans les réglages de ton navigateur, puis réessaie."
              : errorName === "NotFoundError"
                ? "Aucune caméra n’a été détectée sur cet appareil."
                : errorName === "NotReadableError"
                  ? "La caméra est déjà utilisée par une autre application. Ferme-la puis réessaie."
                  : "Impossible d’ouvrir la caméra. Vérifie les autorisations et réessaie.";
          setCameraError(message);
          setCameraReady(false);
        }
      }
    };

    void openCamera();

    return () => {
      cancelled = true;
    };
  }, [facing, stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);
  useEffect(() => () => { if (coverPreview) URL.revokeObjectURL(coverPreview); }, [coverPreview]);

  const setCoverFile = (file: File | null) => {
    setCover(file);
    setCoverPreview(file ? URL.createObjectURL(file) : null);
  };

  const captureCover = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.filter = buildFilterCss(filterId, beauty);
    if (facing === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) setCoverFile(new File([blob], "couverture.jpg", { type: "image/jpeg" }));
    }, "image/jpeg", 0.9);
  };

  const start = async () => {
    if (!cameraReady || !streamRef.current?.getVideoTracks().some((track) => track.readyState === "live")) {
      setCameraError("La caméra n’est pas prête. Autorise son accès ou relance l’aperçu avant de démarrer.");
      return;
    }
    stopCamera();
    setCameraReady(false);
    await onStart({ category, audience, filterId, beauty, cover, commentPermission, slowModeSeconds, bannedWords: [] });
  };

  const canStart = title.trim().length >= 3 && cameraReady && !starting;
  const selected = products.find((product) => product.id === selectedProduct) ?? null;

  const tool = (icon: ReactNode, label: string, onClick: () => void, active = false) => (
    <button key={label} type="button" onClick={onClick} className="flex w-14 flex-col items-center gap-1 text-white active:scale-95">
      <span className={cn("flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-md", active ? "bg-moshi-gradient" : "bg-black/35")}>{icon}</span>
      <span className="text-[10px] font-semibold leading-tight drop-shadow">{label}</span>
    </button>
  );

  const sheetTitle: Record<Exclude<Panel, null>, string> = {
    filters: "Filtres",
    beauty: "Améliorer",
    category: "Catégorie",
    audience: "Qui peut regarder",
    settings: "Réglages du live",
    cover: "Couverture",
    products: "Produit épinglé",
  };

  return (
    <main className="fixed inset-0 z-[100] bg-black text-white">
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        className="absolute inset-0 h-full w-full object-cover"
        style={{ filter: buildFilterCss(filterId, beauty), transform: facing === "user" ? "scaleX(-1)" : undefined }}
      />
      {!cameraReady && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-10 text-center">
          <Radio size={30} className="text-white/50" />
          <p className="text-sm text-white/70">{cameraError || "Ouverture de la caméra…"}</p>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/70" />

      {/* Barre du haut */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" onClick={() => { stopCamera(); onCancel(); }} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-md">
          <X size={21} />
        </button>
        <span className="rounded-full bg-black/35 px-3 py-1.5 text-[11px] font-extrabold backdrop-blur-md">
          {mode === "vendeur" ? "LIVE VENDEUR" : "LIVE"}
        </span>
        <div className="w-10" />
      </div>

      {/* Carte titre : couverture + titre + audience + catégorie */}
      <div className="absolute left-3 right-[76px] top-[calc(max(env(safe-area-inset-top),12px)+56px)] rounded-2xl bg-black/40 p-2.5 backdrop-blur-md">
        <div className="flex gap-2.5">
          <button type="button" onClick={() => setPanel("cover")} aria-label="Choisir la couverture" className="relative h-[76px] w-[58px] shrink-0 overflow-hidden rounded-xl bg-white/15">
            {coverPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverPreview} alt="Couverture du live" className="h-full w-full object-cover" />
            ) : (
              <ImagePlus size={20} className="absolute inset-0 m-auto text-white/70" />
            )}
            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[9px] font-bold">Couverture</span>
          </button>
          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              maxLength={100}
              placeholder="Ajouter un titre"
              aria-label="Titre du live"
              className="w-full bg-transparent text-[15px] font-bold text-white outline-none placeholder:text-white/60"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setPanel("audience")} className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold">
                <Globe size={12} /> {AUDIENCE_LABEL[audience]}
              </button>
              <button type="button" onClick={() => setPanel("category")} className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold">
                <Tag size={12} /> {category ?? "Catégorie"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Colonne d'outils à droite */}
      <div className="absolute right-2 top-[calc(max(env(safe-area-inset-top),12px)+56px)] flex flex-col gap-3">
        {tool(<SwitchCamera size={22} />, "Retourner", () => setFacing((value) => (value === "user" ? "environment" : "user")))}
        {tool(<Sparkles size={22} />, "Améliorer", () => setPanel("beauty"), beauty > 0)}
        {tool(<Palette size={22} />, "Filtres", () => setPanel("filters"), filterId !== "none")}
        {tool(<Settings size={22} />, "Réglages", () => setPanel("settings"))}
      </div>

      {/* Bas : produit (live vendeur), erreur, bouton de lancement */}
      <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(env(safe-area-inset-bottom),16px)]">
        {mode === "vendeur" && (
          <button type="button" onClick={() => setPanel("products")} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-black/45 p-2.5 text-left backdrop-blur-md">
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/15">
              {selected?.imageUrl ? <Image src={selected.imageUrl} alt={selected.title} fill className="object-cover" unoptimized /> : <Package size={20} className="text-white/70" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-extrabold">{selected ? selected.title : "Épingler un produit"}</span>
              <span className="block text-[11px] text-white/65">{selected ? selected.priceLabel : `${products.length} produit${products.length > 1 ? "s" : ""} disponible${products.length > 1 ? "s" : ""}`}</span>
            </span>
            <ChevronRight size={18} className="text-white/60" />
          </button>
        )}

        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-black/60 px-3 py-2 text-center text-xs font-semibold text-red-300 backdrop-blur-md">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={() => void start()}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-moshi-gradient text-base font-extrabold text-white shadow-lg shadow-black/30 transition active:scale-[0.98] disabled:opacity-50"
        >
          {starting ? (
            <>
              <Loader2 className="animate-spin" size={20} /> Préparation du direct…
            </>
          ) : (
            <>
              <Radio size={20} /> Lancer le live
            </>
          )}
        </button>
        {title.trim().length < 3 && <p className="mt-2 text-center text-[11px] text-white/60">Ajoute un titre (3 caractères minimum) pour commencer.</p>}
      </div>

      {/* Feuilles */}
      {panel && (
        <div className="absolute inset-0 z-10 flex items-end bg-black/50" onClick={() => setPanel(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={sheetTitle[panel]}
            className="max-h-[70dvh] w-full overflow-y-auto rounded-t-3xl bg-[#111111]/95 p-5 pb-[max(env(safe-area-inset-bottom),24px)] backdrop-blur-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-extrabold">{sheetTitle[panel]}</h2>
              <button type="button" onClick={() => setPanel(null)} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
                <X size={16} />
              </button>
            </div>

            {panel === "filters" && (
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                {LIVE_FILTERS.map((filter) => (
                  <button key={filter.id} type="button" onClick={() => setFilterId(filter.id)} className={chip(filterId === filter.id)}>
                    {filter.label}
                  </button>
                ))}
              </div>
            )}

            {panel === "beauty" && (
              <div>
                <div className="flex items-center gap-3">
                  <Sparkles size={18} className="shrink-0 text-moshi-pink" />
                  <span className="w-14 shrink-0 text-xs font-bold">Lissage</span>
                  <input type="range" min={0} max={100} value={beauty} onChange={(event) => setBeauty(Number(event.target.value))} aria-label="Intensité du lissage" className="h-1.5 min-w-0 flex-1 accent-moshi-purple" />
                  <span className="w-8 shrink-0 text-right text-xs text-white/60">{beauty}</span>
                </div>
                <p className="mt-3 text-[11px] text-white/50">Un effet de lissage léger et d’éclat, appliqué à ta caméra pendant le live.</p>
              </div>
            )}

            {panel === "category" && (
              <div className="flex flex-wrap gap-2">
                {LIVE_CATEGORIES.map((item) => (
                  <button key={item} type="button" onClick={() => { setCategory((current) => (current === item ? null : item)); setPanel(null); }} className={chip(category === item)}>
                    {item}
                  </button>
                ))}
              </div>
            )}

            {panel === "audience" && (
              <div className="space-y-2">
                {(
                  [
                    ["everyone", "Tout le monde", "Tous les utilisateurs Moshi", Globe],
                    ["followers", "Abonnés seulement", "Seuls ceux qui te suivent", Users],
                  ] as const
                ).map(([id, label, hint, Icon]) => (
                  <button key={id} type="button" onClick={() => { setAudience(id); setPanel(null); }} className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left", audience === id ? "border-moshi-pink/60 bg-moshi-pink/10" : "border-white/10 bg-white/[0.05]")}>
                    <Icon size={20} className="shrink-0 text-moshi-pink" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">{label}</span>
                      <span className="block text-[11px] text-white/55">{hint}</span>
                    </span>
                    {audience === id && <Check size={18} className="text-moshi-pink" />}
                  </button>
                ))}
              </div>
            )}

            {panel === "settings" && (
              <div className="space-y-5">
                <div>
                  <p className="mb-2 flex items-center gap-2 text-xs font-bold text-white/70"><MessageCircle size={14} /> Qui peut commenter</p>
                  <div className="flex flex-wrap gap-2">
                    {([["everyone", "Tout le monde"], ["followers", "Abonnés"], ["nobody", "Personne"]] as const).map(([id, label]) => (
                      <button key={id} type="button" onClick={() => setCommentPermission(id)} className={chip(commentPermission === id)}>{label}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold text-white/70">Mode lent</p>
                  <div className="flex flex-wrap gap-2">
                    {SLOW_MODE_OPTIONS.map((seconds) => (
                      <button key={seconds} type="button" onClick={() => setSlowModeSeconds(seconds)} className={chip(slowModeSeconds === seconds)}>
                        {seconds === 0 ? "Désactivé" : `${seconds} s`}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs font-bold text-white/70">Description (facultatif)</p>
                  <textarea value={description} onChange={(event) => onDescriptionChange(event.target.value)} rows={3} maxLength={1000} placeholder="Décris ce que tu vas présenter…" className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.06] p-3 text-sm text-white outline-none placeholder:text-white/40" />
                </div>
                <p className="text-[11px] text-white/45">Les mots interdits, spectateurs coupés ou bloqués se gèrent pendant le live, dans Plus &gt; Réglages.</p>
              </div>
            )}

            {panel === "cover" && (
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-full bg-white/12 px-4 py-2.5 text-xs font-bold active:scale-95">
                  Choisir une image
                  <input type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) setCoverFile(file); event.target.value = ""; setPanel(null); }} />
                </label>
                <button type="button" onClick={() => { captureCover(); setPanel(null); }} disabled={!cameraReady} className="rounded-full bg-white/12 px-4 py-2.5 text-xs font-bold active:scale-95 disabled:opacity-40">
                  Capturer l’aperçu
                </button>
                {cover && (
                  <button type="button" onClick={() => { setCoverFile(null); setPanel(null); }} className="rounded-full bg-white/12 px-4 py-2.5 text-xs font-bold">
                    Retirer
                  </button>
                )}
              </div>
            )}

            {panel === "products" && (
              <div className="space-y-2">
                {selectedProduct && (
                  <button type="button" onClick={() => { onSelectProduct(null); setPanel(null); }} className="mb-1 text-xs font-bold text-moshi-pink">Retirer le produit</button>
                )}
                {products.length === 0 ? (
                  <p className="rounded-2xl bg-white/5 p-4 text-center text-sm text-white/60">Aucun produit actif en stock dans ta boutique.</p>
                ) : (
                  products.map((product) => (
                    <button key={product.id} type="button" onClick={() => { onSelectProduct(product.id); setPanel(null); }} className={cn("flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left", selectedProduct === product.id ? "border-moshi-pink/60 bg-moshi-pink/10" : "border-white/10 bg-white/[0.05]")}>
                      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
                        {product.imageUrl ? <Image src={product.imageUrl} alt={product.title} fill className="object-cover" unoptimized /> : <Package size={20} className="text-white/50" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{product.title}</span>
                        <span className="block text-[11px] text-white/60">{product.priceLabel} · Stock : {product.stock}</span>
                      </span>
                      {selectedProduct === product.id && <Check size={18} className="text-moshi-pink" />}
                    </button>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
