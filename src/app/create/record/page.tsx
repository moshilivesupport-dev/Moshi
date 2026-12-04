"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Clock3, Flashlight, ImagePlus, Loader2, Music, Sparkles, SwitchCamera, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadVideoToR2 } from "@/lib/video-upload";

type Sound = { id: string; title: string; artist: string | null; url: string };
const FILTERS = [
  { label: "Normal", value: "none" },
  { label: "Noir & Blanc", value: "grayscale(1)" },
  { label: "Sépia", value: "sepia(1)" },
  { label: "Vif", value: "saturate(1.8) contrast(1.12)" },
];
const DURATIONS = [{ label: "3 min", value: 180 }, { label: "1 min", value: 60 }, { label: "30 s", value: 30 }, { label: "15 s", value: 15 }];

function supportedMime() {
  if (typeof MediaRecorder === "undefined") return "";
  return ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

export default function RecordVideoPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const remixVideoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const frameRef = useRef<number | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("environment");
  const [retry, setRetry] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoSize, setVideoSize] = useState("");
  const [torchOn, setTorchOn] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingLimit, setRecordingLimit] = useState(180);
  const [elapsed, setElapsed] = useState(0);
  const [filter, setFilter] = useState(FILTERS[0].value);
  const [effectName, setEffectName] = useState("");
  const [showTools, setShowTools] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [showTimer, setShowTimer] = useState(false);
  const [showMusicMenu, setShowMusicMenu] = useState(false);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [selectedMusic, setSelectedMusic] = useState<Sound | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [canAddProducts, setCanAddProducts] = useState(false);
  const [mode, setMode] = useState<"LIVE" | "CAMÉRA" | "CRÉER" | "AJOUTER PRODUIT">("CAMÉRA");
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewDuration, setPreviewDuration] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [galleryPreview, setGalleryPreview] = useState<string | null>(null);
  const [photoMode, setPhotoMode] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [overlayText, setOverlayText] = useState("");
  const [showPrompter, setShowPrompter] = useState(false);
  const [prompterText, setPrompterText] = useState("");
  const [quality, setQuality] = useState<"1080p" | "720p">("1080p");
  const [facingFlashSupported, setFacingFlashSupported] = useState(false);
  const [notice, setNotice] = useState("");
  const [remixMode, setRemixMode] = useState<"duo" | "collage" | null>(null);
  const [remixVideoId, setRemixVideoId] = useState<string | null>(null);
  const [remixOriginalUrl, setRemixOriginalUrl] = useState("");
  const [remixOriginalCaption, setRemixOriginalCaption] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedMode = params.get("mode");
    const requestedVideoId = params.get("videoId");
    if ((requestedMode !== "duo" && requestedMode !== "collage") || !requestedVideoId) return;
    setRemixMode(requestedMode);
    setRemixVideoId(requestedVideoId);
    setRemixOriginalUrl("/api/videos/" + encodeURIComponent(requestedVideoId));
    let cancelled = false;
    void Promise.all([
      supabase.from("videos").select("id,caption,user_id,allow_share").eq("id", requestedVideoId).eq("status", "published").maybeSingle(),
      supabase.auth.getUser(),
    ]).then(([videoResult, authResult]) => {
      if (cancelled) return;
      const source = videoResult.data;
      if (videoResult.error || !source) {
        setNotice("Cette vidéo ne peut pas être utilisée pour un remix.");
        setRemixMode(null);
        setRemixVideoId(null);
        setRemixOriginalUrl("");
        return;
      }
      if (source.user_id !== authResult.data.user?.id && source.allow_share === false) {
        setNotice("Le créateur n'autorise pas la réutilisation de cette vidéo.");
        setRemixMode(null);
        setRemixVideoId(null);
        setRemixOriginalUrl("");
        return;
      }
      setRemixOriginalCaption(source.caption || "");
    });
    return () => { cancelled = true; };
  }, [supabase]);

  const stopCamera = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      setCameraError(null);
      setVideoSize("");
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Caméra indisponible dans ce navigateur. Ouvre Moshi en HTTPS ou dans Safari.");
        const media = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: cameraFacing },
            width: { ideal: quality === "1080p" ? 1080 : 720 },
            height: { ideal: quality === "1080p" ? 1920 : 1280 },
            aspectRatio: { ideal: 9 / 16 },
          },
          audio: true,
        });
        if (cancelled) { media.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = media;
        setStream(media);
        const track = media.getVideoTracks()[0];
        const capabilities = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
        setFacingFlashSupported(Boolean(capabilities?.torch));
        // L'élément vidéo est monté dès le premier rendu; son flux lui est affecté dans l'effet dédié ci-dessous.
      } catch (err) {
        if (!cancelled) setCameraError(err instanceof Error ? err.message : "Impossible d'ouvrir la caméra.");
      }
    };
    void start();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null; };
  }, [cameraFacing, retry, quality]);

  useEffect(() => {
    if (!stream || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = stream;
    void video.play().then(() => {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (w && h) {
        setVideoSize(`${w} × ${h}`);
        const track = stream.getVideoTracks()[0];
        if (w > h && track?.applyConstraints) {
          void track.applyConstraints({ width: { ideal: quality === "1080p" ? 1080 : 720 }, height: { ideal: quality === "1080p" ? 1920 : 1280 }, aspectRatio: { ideal: 9 / 16 } } as MediaTrackConstraints).catch((e) => console.info("Orientation capteur conservée; recadrage portrait appliqué.", e));
        }
      }
    }).catch(() => setCameraError("La caméra n'a pas pu démarrer. Appuie sur Réessayer."));
    return () => { video.pause(); video.srcObject = null; };
  }, [stream, quality]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) { router.replace("/auth/login"); return; }
      setUserId(user.id);
      try {
        const response = await fetch("/api/profile", { cache: "no-store" });
        const profile = await response.json();
        setCanAddProducts(response.ok && profile?.can_add_products === true);
      } catch { setCanAddProducts(false); }
    })();
    return () => { cancelled = true; };
  }, [router, supabase]);

  useEffect(() => {
    if (!showMusicMenu || sounds.length) return;
    let cancelled = false;
    setLoadingSounds(true);
    void supabase.from("sounds").select("id,title,artist,url:audio_url").order("created_at", { ascending: false }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) setNotice("Impossible de charger les sons pour le moment.");
      else setSounds((data || []) as Sound[]);
      setLoadingSounds(false);
    });
    return () => { cancelled = true; };
  }, [showMusicMenu, sounds.length, supabase]);

  useEffect(() => () => {
    stopCamera();
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl, stopCamera]);

  const flipCamera = () => { if (!isRecording) { stopCamera(); setCameraFacing((v) => v === "user" ? "environment" : "user"); } };
  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !facingFlashSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch { setNotice("Le flash n'est pas disponible sur cette caméra."); }
  };
  const chooseFilter = (value: string, label: string) => {
    setFilter(value);
    setEffectName(label);
    window.setTimeout(() => setEffectName(""), 1800);
  };

  const capturePortraitFrame = (ctx: CanvasRenderingContext2D, source: HTMLVideoElement, width: number, height: number) => {
    const sw = source.videoWidth || width;
    const sh = source.videoHeight || height;
    const scale = Math.max(width / sw, height / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
  };

  const startRecording = async () => {
    if (!streamRef.current || !userId || isRecording || isUploading) return;
    const mimeType = supportedMime();
    if (!mimeType) { setNotice("L'enregistrement vidéo n'est pas pris en charge sur cet appareil."); return; }
    chunksRef.current = [];
    try {
      const source = videoRef.current;
      if (!source || !source.videoWidth) throw new Error("La caméra n'est pas encore prête.");
      const width = 1080;
      const height = 1920;
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.captureStream) throw new Error("L'enregistrement vidéo n'est pas disponible dans ce navigateur.");
      const original = remixMode ? remixVideoRef.current : null;
      if (remixMode && (!original || original.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)) {
        throw new Error("La vidéo d'origine n'est pas encore prête. Attends quelques secondes.");
      }
      if (original) {
        original.muted = false;
        await original.play();
      }
      if (timerSeconds > 0) await new Promise((resolve) => window.setTimeout(resolve, timerSeconds * 1000));
      const draw = () => {
        if (!ctx || !source) return;
        ctx.filter = filter === "none" ? "none" : filter;
        if (remixMode === "duo" && original) {
          capturePortraitFrame(ctx, original, width / 2, height);
          ctx.save(); ctx.beginPath(); ctx.rect(width / 2, 0, width / 2, height); ctx.clip();
          capturePortraitFrame(ctx, source, width / 2, height);
          ctx.restore();
          ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(width / 2 - 2, 0, 4, height);
        } else if (remixMode === "collage" && original) {
          capturePortraitFrame(ctx, original, width, height / 2);
          ctx.save(); ctx.beginPath(); ctx.rect(0, height / 2, width, height / 2); ctx.clip();
          capturePortraitFrame(ctx, source, width, height / 2);
          ctx.restore();
          ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(0, height / 2 - 2, width, 4);
        } else {
          capturePortraitFrame(ctx, source, width, height);
        }
        ctx.filter = "none";
        if (overlayText.trim()) {
          ctx.font = "bold 54px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "white";
          ctx.shadowColor = "rgba(0,0,0,.65)"; ctx.shadowBlur = 8;
          ctx.fillText(overlayText.slice(0, 80), width / 2, height * .78, width * .86);
          ctx.shadowBlur = 0;
        }
        frameRef.current = requestAnimationFrame(draw);
      };
      draw();
      const canvasStream = canvas.captureStream(30);
      const videoTrack = canvasStream.getVideoTracks()[0];
      const audioTracks = [...streamRef.current.getAudioTracks()];
      if (original) {
        const originalCapture = original as HTMLVideoElement & { captureStream?: () => MediaStream; webkitCaptureStream?: () => MediaStream };
        const captureOriginal = originalCapture.captureStream || originalCapture.webkitCaptureStream;
        if (captureOriginal) {
          try {
            const originalAudio = captureOriginal.call(original).getAudioTracks();
            audioTracks.push(...originalAudio);
          } catch (captureError) {
            console.info("Audio de la vidéo source non capturable sur ce navigateur; le micro reste actif.", captureError);
          }
        }
      }
      const recordingStream = new MediaStream([videoTrack, ...audioTracks]);
      const recorder = new MediaRecorder(recordingStream, { mimeType, videoBitsPerSecond: quality === "1080p" ? 5_000_000 : 2_500_000 });
      recorder.ondataavailable = (event) => { if (event.data?.size) chunksRef.current.push(event.data); };
      recorder.onerror = () => { setNotice("Une erreur est survenue pendant l'enregistrement."); setIsRecording(false); };
      recorder.onstop = () => {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        const duration = Math.max(1, Math.min(recordingLimit, Math.ceil((Date.now() - startedAtRef.current) / 1000)));
        const blob = new Blob(chunksRef.current, { type: mimeType.split(";")[0] });
        if (!blob.size) { setNotice("L'enregistrement est vide. Réessaie."); return; }
        setPreviewDuration(duration); setPreviewBlob(blob); setPreviewUrl(URL.createObjectURL(blob));
      };
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      recorder.start(1000);
      setElapsed(0); setIsRecording(true);
      const tick = () => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(seconds);
        if (seconds < recordingLimit && recorder.state !== "inactive") timerRef.current = window.setTimeout(tick, 250);
        else if (recorder.state !== "inactive") recorder.stop();
      };
      timerRef.current = window.setTimeout(tick, 250);
    } catch (err) { setNotice(err instanceof Error ? err.message : "Impossible de démarrer l'enregistrement."); }
  };
  const stopRecording = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    setIsRecording(false);
  };

  const publishPreview = async () => {
    if (!previewBlob || !userId) return;
    setIsUploading(true); setUploadProgress(0); setNotice("");
    const ext = previewBlob.type.includes("mp4") ? "mp4" : "webm";
    const file = new File([previewBlob], `moshi-video-${Date.now()}.${ext}`, { type: previewBlob.type });
    try {
      const createdVideoId = await uploadVideoToR2({
        supabase,
        file,
        durationSeconds: previewDuration,
        caption: selectedMusic ? `Vidéo enregistrée avec la musique : ${selectedMusic.title}` : remixMode === "duo" ? "Duo Moshi" : remixMode === "collage" ? "Collage Moshi" : "Vidéo enregistrée sur Moshi",
        soundId: selectedMusic?.id || null,
        onProgress: setUploadProgress,
      });
      if (remixVideoId && remixMode) {
        const relation = remixMode === "duo" ? { duet_from_id: remixVideoId } : { stitch_from_id: remixVideoId, stitch_start_ms: 0 };
        const { error: relationError } = await supabase.from("videos").update(relation).eq("id", createdVideoId).eq("user_id", userId);
        if (relationError) console.warn("Lien vers la vidéo source non enregistré :", relationError);
      }
      router.replace("/"); router.refresh();
    } catch (err) { setNotice(err instanceof Error ? err.message : "Publication impossible."); setIsUploading(false); }
  };

  const openMusicPreview = (music: Sound) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlayingPreview && selectedMusic?.id === music.id) { audio.pause(); setIsPlayingPreview(false); return; }
    audio.src = music.url;
    void audio.play().then(() => { setSelectedMusic(music); setIsPlayingPreview(true); }).catch(() => setNotice("Lecture de ce son impossible."));
  };
  const chooseMusic = (music: Sound) => {
    setSelectedMusic(music); setShowMusicMenu(false);
    audioRef.current?.pause(); setIsPlayingPreview(false);
  };
  const handleGallery = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file); setGalleryPreview(url); setNotice("Image sélectionnée dans la galerie.");
    } else if (file.type.startsWith("video/")) {
      const dbRequest = indexedDB.open("moshi-create-video-draft", 1);
      dbRequest.onupgradeneeded = () => { if (!dbRequest.result.objectStoreNames.contains("drafts")) dbRequest.result.createObjectStore("drafts"); };
      dbRequest.onsuccess = () => {
        const db = dbRequest.result;
        const tx = db.transaction("drafts", "readwrite");
        tx.objectStore("drafts").put({ file, caption: "", visibility: "public", allowComments: true, allowShare: true, allowDownload: false, soundId: selectedMusic?.id || "", thumbnailUrl: null, duration: 0, coverSecond: 0 }, "current");
        tx.oncomplete = () => { db.close(); router.push("/create"); };
      };
    }
  };
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1920;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.filter = filter === "none" ? "none" : filter;
    capturePortraitFrame(ctx, video, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = `moshi-photo-${Date.now()}.jpg`; link.click();
      URL.revokeObjectURL(url); setNotice("Photo enregistrée sur ton appareil.");
    }, "image/jpeg", .92);
  };
  const leaveCamera = () => {
    if (isRecording) stopRecording();
    if (previewBlob) {
      if (window.confirm("Quitter et supprimer ?\n\nTon clip enregistré sera supprimé de cet écran.")) router.back();
      return;
    }
    router.back();
  };
  const switchMode = (next: typeof mode) => {
    // TikTok-style: changer de mode sans quitter l'écran caméra.
    if (isRecording || isUploading) return;
    setMode(next);
    setPhotoMode(false);
    setTextMode(false);
    setShowTimer(false);
    setShowTools(false);
    setNotice("");
  };

  const handleMainAction = () => {
    if (mode === "LIVE") {
      router.push("/live/start");
      return;
    }
    if (mode === "AJOUTER PRODUIT") {
      router.push("/seller");
      return;
    }
    if (photoMode) {
      capturePhoto();
      return;
    }
    if (isRecording) {
      stopRecording();
      return;
    }
    void startRecording();
  };

  if (isUploading) return <main className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#FAF8FF] p-6 text-gray-800"><Loader2 className="mb-4 h-12 w-12 animate-spin text-violet-600"/><h2 className="text-xl font-bold">Publication en cours…</h2><div className="mt-5 h-2 w-full max-w-xs overflow-hidden rounded-full bg-violet-100"><div className="h-full moshi-gradient" style={{width:`${uploadProgress}%`}}/></div><p className="mt-2 text-sm text-gray-500">{uploadProgress}%</p></main>;

  if (previewBlob && previewUrl) return (
    <main className="fixed inset-0 z-[90] flex flex-col bg-[#FAF8FF] px-3 pt-[calc(env(safe-area-inset-top)+10px)] pb-[calc(env(safe-area-inset-bottom)+12px)]">
      <header className="mb-3 flex items-center justify-between"><button onClick={()=>{URL.revokeObjectURL(previewUrl);setPreviewBlob(null);setPreviewUrl(null);}} className="rounded-full bg-white p-3 shadow" aria-label="Reprendre"><X/></button><strong>Aperçu de ta vidéo</strong><span className="w-10"/></header>
      <div className="min-h-0 flex-1 overflow-hidden rounded-[28px] bg-violet-100"><video src={previewUrl} autoPlay loop playsInline controls className="h-full w-full object-contain"/></div>
      {notice && <p className="my-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{notice}</p>}
      <div className="mt-4 flex gap-3"><button onClick={()=>{URL.revokeObjectURL(previewUrl);setPreviewBlob(null);setPreviewUrl(null);}} className="flex-1 rounded-full border border-violet-200 bg-white py-3 font-bold">Reprendre</button><button onClick={()=>void publishPreview()} className="moshi-gradient flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-bold text-white"><Check size={18}/> Publier</button></div>
    </main>
  );

  return (
    <main className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-[#FAF8FF] text-gray-900" style={{paddingTop:"env(safe-area-inset-top)"}}>
      <audio ref={audioRef} onEnded={()=>setIsPlayingPreview(false)}/>
      <input ref={galleryRef} type="file" accept="image/*,video/*" onChange={handleGallery} className="hidden"/>
      <section className="relative mx-2 mt-1 min-h-0 flex-1 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#E9DFFF] via-[#BDA8F6] to-[#E9C6F3]">
        <video ref={videoRef} autoPlay muted playsInline className={`${remixMode === "duo" ? "absolute left-0 top-0 h-full w-1/2 object-cover" : remixMode === "collage" ? "absolute left-0 top-0 h-1/2 w-full object-cover" : "absolute inset-0 h-full w-full object-cover"} ${stream ? "opacity-100" : "opacity-0"}`} style={{transform:cameraFacing==="user"?"scaleX(-1)":"none",filter}} onLoadedMetadata={(event)=>{const v=event.currentTarget;if(v.videoWidth&&v.videoHeight)setVideoSize(`${v.videoWidth} × ${v.videoHeight}`);}}/>
        {remixMode && remixOriginalUrl && <video ref={remixVideoRef} src={remixOriginalUrl} autoPlay loop playsInline className={remixMode === "duo" ? "absolute right-0 top-0 h-full w-1/2 object-cover" : "absolute bottom-0 left-0 h-1/2 w-full object-cover"} onCanPlay={event=>{event.currentTarget.play().catch(()=>undefined);}}/>}
        {remixMode && <div className={remixMode === "duo" ? "pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-[10px] font-bold text-white" : "pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 px-3 py-1 text-[10px] font-bold text-white"}>{remixMode === "duo" ? "DUO" : "COLLAGE"}</div>}
        {!stream && !cameraError && <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#E9DFFF] via-[#BDA8F6] to-[#E9C6F3]"><Loader2 className="h-10 w-10 animate-spin text-white drop-shadow"/></div>}
        {cameraError && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#E9DFFF] via-[#BDA8F6] to-[#E9C6F3] px-7 text-center text-white"><p className="font-semibold drop-shadow">{cameraError}</p><button onClick={()=>setRetry(v=>v+1)} className="rounded-full bg-white px-6 py-3 font-bold text-violet-700">Réessayer</button><button onClick={()=>galleryRef.current?.click()} className="text-sm font-semibold underline">Importer depuis la galerie</button></div>}
        {overlayText && <div className="pointer-events-none absolute bottom-[34%] left-5 right-5 text-center text-2xl font-extrabold text-white drop-shadow-[0_2px_5px_rgba(0,0,0,.8)]">{overlayText}</div>}
        {showPrompter && <div className="absolute left-12 right-16 top-[30%] max-h-32 overflow-auto rounded-2xl bg-black/35 p-3 text-center text-sm text-white backdrop-blur">{prompterText || "Ton texte de prompteur apparaîtra ici."}</div>}

        <header className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between">
          {remixMode && <span className="absolute left-1/2 top-14 max-w-[70%] -translate-x-1/2 truncate rounded-full bg-black/45 px-3 py-1 text-[10px] font-semibold text-white">{remixOriginalCaption || "Vidéo d'origine"}</span>}
          <button onClick={leaveCamera} disabled={isRecording} aria-label="Fermer la caméra" className="flex h-11 w-11 items-center justify-center text-white drop-shadow-[0_1px_4px_rgba(0,0,0,.7)]"><X size={29}/></button>
          <button onClick={()=>setShowMusicMenu(true)} disabled={isRecording} className="flex items-center gap-2 rounded-full border border-white/60 bg-white/75 px-4 py-2.5 text-sm font-semibold text-gray-800 shadow-sm backdrop-blur-xl"><Music size={16}/>{selectedMusic?.title || "Ajouter un son"}</button>
          <span className="w-11"/>
        </header>

        <aside className="absolute right-2 top-[76px] z-20 flex max-h-[calc(100%-260px)] flex-col items-center gap-1 overflow-y-auto text-white">
          <button onClick={flipCamera} disabled={isRecording} aria-label="Retourner la caméra" className="flex min-h-11 w-11 items-center justify-center drop-shadow"><SwitchCamera size={24}/></button>
          {facingFlashSupported && <button onClick={()=>void toggleTorch()} aria-label="Flash" className="flex min-h-11 w-11 items-center justify-center drop-shadow"><Flashlight size={22} className={torchOn?"text-yellow-200":""}/></button>}
          <span className="my-1 h-px w-6 bg-white/70"/>
          <button onClick={()=>setShowTimer(v=>!v)} aria-label="Minuterie" className="flex min-h-11 w-11 flex-col items-center justify-center drop-shadow"><Clock3 size={21}/><small className="text-[9px]">{timerSeconds||"Off"}</small></button>
          <button onClick={()=>setNotice("Disposition : le format portrait plein écran est actif.")} aria-label="Disposition" className="flex min-h-11 w-11 items-center justify-center text-xl drop-shadow">▦</button>
          <button onClick={()=>chooseFilter(filter==="none"?"saturate(1.8) contrast(1.12)":"none",filter==="none"?"Vif":"Normal")} aria-label="Effets et beauté" className="relative flex min-h-11 w-11 items-center justify-center drop-shadow"><span className="moshi-gradient flex h-8 w-8 items-center justify-center rounded-full"><Sparkles size={17}/></span>{filter!=="none"&&<Check size={12} className="absolute bottom-0 right-0 rounded-full bg-white text-violet-700"/>}</button>
          <button onClick={()=>setShowPrompter(v=>!v)} aria-label="Prompteur" className="flex min-h-11 w-11 items-center justify-center text-[10px] font-bold drop-shadow">TXT</button>
          <button onClick={()=>setShowTools(v=>!v)} aria-label="Plus d'outils" className="flex min-h-11 w-11 items-center justify-center drop-shadow"><ChevronDown size={24}/></button>
        </aside>

        {showTimer && <div className="absolute right-14 top-[172px] z-30 flex gap-2 rounded-2xl bg-white/90 p-2 text-xs font-bold text-gray-800 shadow backdrop-blur"><button onClick={()=>{setTimerSeconds(3);setShowTimer(false);}}>3 s</button><button onClick={()=>{setTimerSeconds(10);setShowTimer(false);}}>10 s</button><button onClick={()=>{setTimerSeconds(0);setShowTimer(false);}}>Off</button></div>}
        {showTools && <div className="absolute right-14 top-[320px] z-30 flex flex-col gap-3 rounded-2xl bg-white/90 p-3 text-xs font-semibold text-gray-800 shadow backdrop-blur"><button onClick={()=>{setNotice("Vitesse normale sélectionnée.");setShowTools(false);}}>Vitesse 1×</button><button onClick={()=>{setNotice("Écran vert : sélection à venir.");setShowTools(false);}}>Écran vert</button><button onClick={()=>{setNotice("Mains libres : démarre l'enregistrement avec le bouton.");setShowTools(false);}}>Mains libres</button><button onClick={()=>{setQuality(v=>v==="1080p"?"720p":"1080p");setShowTools(false);}}>Qualité {quality}</button></div>}

        {effectName && <div className="absolute bottom-[222px] left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/30 px-4 py-1.5 text-xs font-bold text-white backdrop-blur">{effectName}</div>}
        {notice && <div className="absolute bottom-[180px] left-4 right-4 z-30 rounded-xl bg-white/90 px-3 py-2 text-center text-xs font-semibold text-violet-800 shadow">{notice}<button onClick={()=>setNotice("")} className="ml-2">✕</button></div>}

        {mode!=="LIVE" && mode!=="AJOUTER PRODUIT" && <div className="absolute bottom-[126px] left-3 right-3 z-20 flex items-center justify-center gap-1.5 overflow-x-auto scrollbar-hide">
          {DURATIONS.map((item)=><button key={item.value} onClick={()=>{setRecordingLimit(item.value);setPhotoMode(false);setTextMode(false);}} className={recordingLimit===item.value&&!photoMode&&!textMode?"rounded-full bg-white px-3 py-2 text-xs font-extrabold text-gray-900 shadow":"shrink-0 px-2 py-2 text-xs font-bold text-white drop-shadow"}>{item.label}</button>)}
          <button onClick={()=>{setPhotoMode(true);setTextMode(false);}} className={photoMode?"rounded-full bg-white px-3 py-2 text-xs font-extrabold text-gray-900":"px-2 py-2 text-xs font-bold text-white drop-shadow"}>PHOTO</button>
          <button onClick={()=>{setTextMode(true);setPhotoMode(false);}} className={textMode?"rounded-full bg-white px-3 py-2 text-xs font-extrabold text-gray-900":"px-2 py-2 text-xs font-bold text-white drop-shadow"}>TEXTE</button>
        </div>}

        <div className="absolute bottom-3 left-2 right-2 z-20 flex items-center justify-center gap-1">
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1 overflow-x-auto scrollbar-hide">
            {FILTERS.slice(0,2).map((f)=><button key={f.value} onClick={()=>chooseFilter(f.value,f.label)} disabled={isRecording} className="relative h-[64px] w-[64px] shrink-0 overflow-hidden rounded-full border-2 border-white shadow"><video ref={(node)=>{if(node&&stream&&node.srcObject!==stream){node.srcObject=stream;void node.play().catch(()=>undefined);}}} className="h-full w-full object-cover" muted playsInline style={{filter:f.value,transform:cameraFacing==="user"?"scaleX(-1)":"none"}}/><span className="absolute inset-0 flex items-end justify-center bg-black/15 pb-1 text-[8px] font-bold text-white">{f.label}</span></button>)}
          </div>
          <div className="flex w-[88px] shrink-0 flex-col items-center">
            {isRecording&&<span className="mb-1 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold text-white">{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</span>}
            <button onClick={handleMainAction} disabled={(mode==="CAMÉRA"||mode==="CRÉER")&&(!stream||!userId||Boolean(cameraError))} aria-label={mode==="LIVE"?"Démarrer un live":mode==="AJOUTER PRODUIT"?"Ajouter un produit":isRecording?"Arrêter l'enregistrement":photoMode?"Prendre une photo":"Démarrer l'enregistrement"} className="flex h-[84px] w-[84px] items-center justify-center rounded-full border-[4px] border-white bg-transparent shadow-[0_2px_12px_rgba(0,0,0,.2)] disabled:opacity-50">
              <span className={`moshi-gradient flex items-center justify-center ${isRecording?"h-8 w-8 rounded-md":"h-[68px] w-[68px] rounded-full"}`}>{isRecording&&<span className="h-4 w-4 rounded-sm bg-white/90"/>}</span>
            </button>
            {mode==="LIVE"&&<span className="mt-1 rounded-full bg-rose-500 px-3 py-1 text-[10px] font-extrabold text-white shadow">DÉMARRER LE LIVE</span>}
            {mode==="AJOUTER PRODUIT"&&<span className="mt-1 rounded-full bg-white/90 px-3 py-1 text-[10px] font-extrabold text-violet-700 shadow">AJOUTER UN PRODUIT</span>}
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-hide">
            {FILTERS.slice(2).map((f)=><button key={f.value} onClick={()=>chooseFilter(f.value,f.label)} disabled={isRecording} className="relative h-[64px] w-[64px] shrink-0 overflow-hidden rounded-full border-2 border-white shadow"><video ref={(node)=>{if(node&&stream&&node.srcObject!==stream){node.srcObject=stream;void node.play().catch(()=>undefined);}}} className="absolute inset-0 h-full w-full object-cover" muted playsInline style={{filter:f.value,transform:cameraFacing==="user"?"scaleX(-1)":"none"}}/><span className="absolute inset-0 flex items-end justify-center bg-black/15 pb-1 text-[8px] font-bold text-white">{f.label}</span></button>)}
          </div>
        </div>
        {textMode && <div className="absolute bottom-[220px] left-4 right-16 z-30"><input value={overlayText} onChange={e=>setOverlayText(e.target.value)} placeholder="Écris ton texte…" className="w-full rounded-xl bg-white/90 px-3 py-2 text-sm text-gray-900 shadow outline-none"/></div>}
        {showPrompter && <div className="absolute bottom-[220px] left-4 right-16 z-30"><textarea value={prompterText} onChange={e=>setPrompterText(e.target.value)} placeholder="Texte du prompteur…" className="w-full rounded-xl bg-white/90 p-3 text-sm text-gray-900 shadow outline-none"/></div>}
        {videoSize && <span className="absolute left-3 top-[64px] z-10 rounded-full bg-black/20 px-2 py-1 text-[9px] text-white">{videoSize}</span>}
      </section>

      <footer className="flex h-[96px] shrink-0 items-center gap-4 border-t border-violet-100 bg-white px-4" style={{paddingBottom:"env(safe-area-inset-bottom)"}}>
        <button onClick={()=>galleryRef.current?.click()} aria-label="Ouvrir la galerie" className="relative h-12 w-12 shrink-0 rounded-xl border border-violet-100 bg-violet-50 shadow-sm">
          {galleryPreview?<img src={galleryPreview} alt="Galerie" className="h-full w-full rounded-xl object-cover"/>:<><span className="absolute -right-1 -top-1 h-10 w-10 rotate-6 rounded-xl border border-violet-200 bg-white"/><span className="absolute inset-0 flex items-center justify-center"><ImagePlus className="text-violet-600" size={21}/></span></>}
        </button>
        <nav className="flex min-w-0 flex-1 items-center justify-around gap-4 overflow-x-auto whitespace-nowrap scrollbar-hide">
          {(["LIVE","CAMÉRA","CRÉER",...(canAddProducts?["AJOUTER PRODUIT"]:[])] as typeof mode[]).map((item)=><button key={item} onClick={()=>switchMode(item)} className={mode===item?"text-xs font-extrabold text-violet-700":"text-xs font-semibold text-gray-500"}>{item}</button>)}
        </nav>
      </footer>

      {showMusicMenu && <div className="fixed inset-0 z-[100] flex flex-col justify-end bg-black/20"><div className="flex h-[68%] flex-col rounded-t-[28px] bg-white p-5 text-gray-900" style={{paddingBottom:"max(20px,env(safe-area-inset-bottom))"}}><div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">Ajouter un son</h2><button onClick={()=>setShowMusicMenu(false)} className="rounded-full bg-gray-100 p-2"><X size={20}/></button></div><div className="min-h-0 flex-1 space-y-3 overflow-y-auto">{loadingSounds?<Loader2 className="mx-auto animate-spin text-violet-600"/>:sounds.length===0?<p className="py-10 text-center text-sm text-gray-400">Aucun son disponible pour le moment.</p>:sounds.map(music=><div key={music.id} className="flex items-center justify-between rounded-2xl border border-gray-100 bg-gray-50 p-3"><div><p className="text-sm font-semibold">{music.title}</p>{music.artist&&<p className="text-xs text-gray-400">{music.artist}</p>}</div><div className="flex items-center gap-2"><button onClick={()=>openMusicPreview(music)} className="rounded-full bg-gray-800 px-3 py-2 text-xs font-bold text-white">{isPlayingPreview&&selectedMusic?.id===music.id?"Pause":"Écouter"}</button><button onClick={()=>chooseMusic(music)} className="moshi-gradient rounded-full px-4 py-2 text-xs font-bold text-white">Utiliser</button></div></div>)}</div></div></div>}
    </main>
  );
}