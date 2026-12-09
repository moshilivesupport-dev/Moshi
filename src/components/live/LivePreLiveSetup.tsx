"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Check,
  Globe,
  ImagePlus,
  Loader2,
  MessageCircle,
  Package,
  Radio,
  Settings,
  Sparkles,
  SwitchCamera,
  Tag,
  Timer,
  Users,
  Video,
  X,
  Wand2,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { LiveCard, LiveRow, LiveSheet } from "@/components/live/LiveSheetKit";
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

type Panel = "beauty" | "category" | "audience" | "settings" | "comments" | "description" | "cover" | "products" | null;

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

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
      })
      .catch((cause) => {
        console.error("Aperçu caméra :", cause);
        if (!cancelled) setCameraError("Autorise l’accès à la caméra pour voir l’aperçu.");
      });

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
    stopCamera();
    await onStart({ category, audience, filterId, beauty, cover, commentPermission, slowModeSeconds, bannedWords: [] });
  };

  const canStart = title.trim().length >= 3 && !starting;
  const selected = products.find((product) => product.id === selectedProduct) ?? null;

  const tool = (icon: ReactNode, label: string, onClick: () => void, active = false) => (
    <button key={label} type="button" onClick={onClick} className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-white active:scale-95">
      <span className={cn("flex h-8 items-center justify-center drop-shadow-[0_1px_3px_rgba(0,0,0,.6)]", active && "text-moshi-pink")}>{icon}</span>
      <span className="text-[12px] font-bold leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,.7)]">{label}</span>
    </button>
  );

  const panelTitle: Record<Exclude<Panel, null>, string> = {
    beauty: "Embellir",
    category: "Catégorie",
    audience: "Qui peut regarder",
    settings: "Paramètres",
    comments: "Commentaires",
    description: "Description",
    cover: "Couverture",
    products: "Produit épinglé",
  };
  const subPanel = panel !== null && panel !== "settings" && panel !== "beauty" && panel !== "cover" && panel !== "products";
  const commentLabel = { everyone: "Tout le monde", followers: "Abonnés", nobody: "Personne" }[commentPermission];

  const chipBtn = (active: boolean) =>
    cn("shrink-0 rounded-full px-4 py-2.5 text-[13px] font-bold transition active:scale-95", active ? "bg-moshi-gradient text-white" : "bg-[#333333] text-white/80");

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
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/55" />

      {/* Haut : fermer + pastille du mode */}
      <div className="absolute inset-x-0 top-0 flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),12px)]">
        <button type="button" onClick={() => { stopCamera(); onCancel(); }} aria-label="Fermer" className="flex h-10 w-10 shrink-0 items-center justify-center">
          <X size={24} strokeWidth={2.2} />
        </button>
        <span className="flex h-11 min-w-0 items-center gap-2 rounded-full bg-black/35 px-4 text-[15px] font-extrabold backdrop-blur-md">
          <Radio size={18} className="shrink-0 text-moshi-pink" />
          <span className="truncate">{mode === "vendeur" ? "LIVE vendeur" : "LIVE Moshi"}</span>
        </span>
      </div>

      {/* Rangée d'outils */}
      <div className={cn("absolute inset-x-0 flex items-start px-3", mode === "vendeur" ? "bottom-[calc(max(env(safe-area-inset-bottom),12px)+318px)]" : "bottom-[calc(max(env(safe-area-inset-bottom),12px)+232px)]")}>
        {tool(<SwitchCamera size={24} strokeWidth={1.8} />, "Retourner", () => setFacing((value) => (value === "user" ? "environment" : "user")))}
        {tool(<Wand2 size={24} strokeWidth={1.8} />, "Embellir", () => setPanel("beauty"), beauty > 0 || filterId !== "none")}
        {tool(<ImagePlus size={24} strokeWidth={1.8} />, "Couverture", () => setPanel("cover"), !!cover)}
        {mode === "vendeur" && tool(<Package size={24} strokeWidth={1.8} />, "Produit", () => setPanel("products"), !!selected)}
        {tool(<Settings size={24} strokeWidth={1.8} />, "Paramètres", () => setPanel("settings"))}
      </div>

      {/* Carte : produit en vitrine d'abord (live vendeur), puis titre, audience, bouton */}
      <div className="absolute inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),12px)+44px)] rounded-[26px] bg-black/50 p-3 backdrop-blur-xl">
        {mode === "vendeur" && (
          <>
            <p className="mb-1.5 px-1 text-[10.5px] font-extrabold uppercase tracking-wider text-moshi-pink">Produit en vitrine</p>
            <button type="button" onClick={() => setPanel("products")} className="mb-2.5 flex w-full items-center gap-3 rounded-2xl bg-white/10 p-2 text-left active:bg-white/15">
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/15">
                {selected?.imageUrl ? <Image src={selected.imageUrl} alt={selected.title} fill className="object-cover" unoptimized /> : <Package size={20} className="text-white/70" />}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[14px] font-bold">{selected ? selected.title : "Choisir un produit"}</span>
                <span className="block text-[12px] text-white/65">{selected ? `${selected.priceLabel} · ${selected.stock} en stock` : `${products.length} produit${products.length > 1 ? "s" : ""} disponible${products.length > 1 ? "s" : ""}`}</span>
              </span>
              <span className="shrink-0 rounded-full bg-white/18 px-3.5 py-2 text-[12px] font-extrabold">{selected ? "Changer" : "Choisir"}</span>
            </button>
          </>
        )}

        <div className="flex items-center gap-3 px-1">
          <button type="button" onClick={() => setPanel("cover")} aria-label="Choisir la couverture" className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-white/15">
            {coverPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverPreview} alt="Couverture du live" className="h-full w-full object-cover" />
            ) : (
              <ImagePlus size={17} className="absolute inset-0 m-auto text-white/70" />
            )}
          </button>
          <input
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            maxLength={100}
            placeholder="Titre du live…"
            aria-label="Titre du live"
            className="min-w-0 flex-1 bg-transparent text-[18px] font-extrabold text-white outline-none placeholder:text-white/55"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-2 px-1">
          <button type="button" onClick={() => setPanel("audience")} className="flex items-center gap-1.5 rounded-full bg-white/14 px-3.5 py-2 text-[12.5px] font-bold">
            <Globe size={14} /> {AUDIENCE_LABEL[audience]}
          </button>
          <button type="button" onClick={() => setPanel("category")} className="flex items-center gap-1.5 rounded-full bg-white/14 px-3.5 py-2 text-[12.5px] font-bold">
            <Tag size={14} /> {category ? `Catégorie · ${category}` : "Catégorie"}
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-2.5 rounded-xl bg-black/50 px-3 py-2 text-center text-[12.5px] font-semibold text-red-300">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={!canStart}
          onClick={() => void start()}
          className="mt-3 flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-moshi-gradient text-[17px] font-extrabold text-[#1A1030] transition active:scale-[0.98] disabled:opacity-55"
        >
          {starting ? (
            <>
              <Loader2 className="animate-spin" size={20} /> Préparation…
            </>
          ) : mode === "vendeur" ? (
            "Lancer le live vendeur"
          ) : (
            "Lancer le live"
          )}
        </button>
      </div>

      {/* Sélecteur de source, comme sur TikTok */}
      <div className="absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),12px)] flex h-8 items-center justify-center gap-2 text-[17px] font-extrabold">
        <Video size={22} fill="currentColor" />
        <span>Caméra de l’appareil</span>
      </div>


      {/* Feuilles */}
      <LiveSheet
        open={panel !== null}
        onClose={() => setPanel(null)}
        title={panel === "settings" ? undefined : panel ? panelTitle[panel] : undefined}
        onBack={subPanel ? () => setPanel("settings") : undefined}
        label={panel ? panelTitle[panel] : "Réglages"}
        maxHeight="82dvh"
      >
        {panel === "settings" && (
          <>
            <div className="grid grid-cols-3 gap-2 px-1 pb-4 pt-5">
              {([
                [<Tag key="c" size={26} />, "Catégorie", "category"],
                [<ImagePlus key="i" size={26} />, "Couverture", "cover"],
                [<MessageCircle key="m" size={26} />, "Commentaires", "comments"],
              ] as const).map(([icon, label, target]) => (
                <button key={label} type="button" onClick={() => setPanel(target)} className="flex flex-col items-center gap-2 active:scale-95">
                  <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#333333]">{icon}</span>
                  <span className="text-[12.5px] font-semibold text-white/90">{label}</span>
                </button>
              ))}
            </div>
            <LiveCard>
              <LiveRow icon={<Globe size={22} />} label="Qui peut regarder" value={AUDIENCE_LABEL[audience]} onClick={() => setPanel("audience")} />
              <LiveRow icon={<Tag size={22} />} label="Catégorie" value={category ?? "Aucune"} onClick={() => setPanel("category")} />
              <LiveRow icon={<MessageCircle size={22} />} label="Qui peut commenter" value={commentLabel} onClick={() => setPanel("comments")} />
            </LiveCard>
            <LiveCard>
              <LiveRow icon={<Timer size={22} />} label="Mode lent" value={slowModeSeconds === 0 ? "Désactivé" : `${slowModeSeconds} s`} onClick={() => setPanel("comments")} />
              <LiveRow icon={<Sparkles size={22} />} label="Description" value={description.trim() ? "Ajoutée" : undefined} onClick={() => setPanel("description")} />
            </LiveCard>
            <p className="px-2 pb-2 text-[12.5px] text-white/45">Les mots interdits, comptes en sourdine, bloqués et modérateurs se gèrent pendant le live, dans Plus &gt; Paramètres d’administration.</p>
          </>
        )}

        {panel === "beauty" && (
          <div className="px-1 pt-2">
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Filtres</p>
            <div className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {LIVE_FILTERS.map((filter) => (
                <button key={filter.id} type="button" onClick={() => setFilterId(filter.id)} className={chipBtn(filterId === filter.id)}>{filter.label}</button>
              ))}
            </div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Lissage</p>
            <div className="flex items-center gap-3 pb-4">
              <Sparkles size={20} className="shrink-0 text-moshi-pink" />
              <input type="range" min={0} max={100} value={beauty} onChange={(event) => setBeauty(Number(event.target.value))} aria-label="Intensité du lissage" className="h-1.5 min-w-0 flex-1 accent-moshi-purple" />
              <span className="w-8 shrink-0 text-right text-sm text-white/60">{beauty}</span>
            </div>
          </div>
        )}

        {panel === "category" && (
          <div className="flex flex-wrap gap-2 px-1 pt-3">
            {LIVE_CATEGORIES.map((item) => (
              <button key={item} type="button" onClick={() => { setCategory((current) => (current === item ? null : item)); setPanel("settings"); }} className={chipBtn(category === item)}>{item}</button>
            ))}
          </div>
        )}

        {panel === "audience" && (
          <LiveCard className="mt-3">
            {(
              [
                ["everyone", "Tout le monde", "Tous les utilisateurs Moshi", Globe],
                ["followers", "Abonnés seulement", "Seuls ceux qui te suivent", Users],
              ] as const
            ).map(([id, label, hint, Icon]) => (
              <button key={id} type="button" onClick={() => { setAudience(id); setPanel("settings"); }} className="flex w-full items-center gap-3.5 px-4 py-4 text-left active:bg-white/[0.06]">
                <Icon size={22} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold">{label}</span>
                  <span className="block text-[12.5px] text-white/50">{hint}</span>
                </span>
                {audience === id && <Check size={20} className="text-moshi-pink" />}
              </button>
            ))}
          </LiveCard>
        )}

        {panel === "comments" && (
          <div className="px-1 pt-3">
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Qui peut commenter</p>
            <div className="mb-5 flex flex-wrap gap-2">
              {([["everyone", "Tout le monde"], ["followers", "Abonnés"], ["nobody", "Personne"]] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setCommentPermission(id)} className={chipBtn(commentPermission === id)}>{label}</button>
              ))}
            </div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Mode lent</p>
            <div className="flex flex-wrap gap-2 pb-3">
              {SLOW_MODE_OPTIONS.map((seconds) => (
                <button key={seconds} type="button" onClick={() => setSlowModeSeconds(seconds)} className={chipBtn(slowModeSeconds === seconds)}>{seconds === 0 ? "Désactivé" : `${seconds} s`}</button>
              ))}
            </div>
          </div>
        )}

        {panel === "description" && (
          <div className="px-1 pt-3">
            <textarea value={description} onChange={(event) => onDescriptionChange(event.target.value)} rows={5} maxLength={1000} placeholder="Décris ce que tu vas présenter…" className="w-full resize-none rounded-2xl bg-[#2B2B2B] p-4 text-[15px] text-white outline-none placeholder:text-white/40" />
            <p className="mt-1 text-right text-[12px] text-white/40">{description.length}/1000</p>
          </div>
        )}

        {panel === "cover" && (
          <div className="flex flex-wrap gap-2 px-1 pt-4 pb-2">
            <label className="cursor-pointer rounded-full bg-[#333333] px-5 py-3 text-[14px] font-bold active:scale-95">
              Choisir une image
              <input type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) setCoverFile(file); event.target.value = ""; setPanel(null); }} />
            </label>
            <button type="button" onClick={() => { captureCover(); setPanel(null); }} disabled={!cameraReady} className="rounded-full bg-[#333333] px-5 py-3 text-[14px] font-bold active:scale-95 disabled:opacity-40">Capturer l’aperçu</button>
            {cover && <button type="button" onClick={() => { setCoverFile(null); setPanel(null); }} className="rounded-full bg-[#333333] px-5 py-3 text-[14px] font-bold">Retirer</button>}
          </div>
        )}

        {panel === "products" && (
          <div className="space-y-2 pt-3">
            {selectedProduct && <button type="button" onClick={() => { onSelectProduct(null); setPanel(null); }} className="mb-1 px-1 text-[13px] font-bold text-moshi-pink">Retirer le produit</button>}
            {products.length === 0 ? (
              <p className="rounded-2xl bg-[#2B2B2B] p-4 text-center text-sm text-white/60">Aucun produit actif en stock dans ta boutique.</p>
            ) : (
              <LiveCard>
                {products.map((product) => (
                  <button key={product.id} type="button" onClick={() => { onSelectProduct(product.id); setPanel(null); }} className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-white/[0.06]">
                    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
                      {product.imageUrl ? <Image src={product.imageUrl} alt={product.title} fill className="object-cover" unoptimized /> : <Package size={20} className="text-white/50" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold">{product.title}</span>
                      <span className="block text-[12.5px] text-white/55">{product.priceLabel} · Stock : {product.stock}</span>
                    </span>
                    {selectedProduct === product.id && <Check size={20} className="text-moshi-pink" />}
                  </button>
                ))}
              </LiveCard>
            )}
          </div>
        )}
      </LiveSheet>
    </main>
  );
}
