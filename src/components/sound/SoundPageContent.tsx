"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Bookmark, Check, Music2, Play, Plus, Share2, Sparkles } from "lucide-react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

type Sound = { id: string; title: string; artist: string | null; audio_url: string | null; duration: number | null; usage_count: number | null };
type Video = { id: string; user_id: string; caption: string | null; thumbnail_url: string | null; like_count: number | null; created_at: string; profiles?: { username: string | null; avatar_url: string | null; full_name: string | null; artist_status?: string | null } | null };

export default function SoundPageContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const soundId = params.id;
  const [sound, setSound] = useState<Sound | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [favorite, setFavorite] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activeVideo, setActiveVideo] = useState<Video | null>(null);
  const [originalVideoId, setOriginalVideoId] = useState<string | null>(null);
  const [artistProfileId, setArtistProfileId] = useState<string | null>(null);

  useEffect(() => {
    if (soundId === "original") setOriginalVideoId(new URLSearchParams(window.location.search).get("videoId"));
  }, [soundId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (cancelled) return;
        setUserId(auth.user?.id ?? null);
        if (soundId === "original") {
          if (!originalVideoId) { setError("Cette piste audio n’est pas disponible."); return; }
          const { data: video, error: videoError } = await supabase.from("videos").select("id,user_id,caption,thumbnail_url,like_count,created_at").eq("id", originalVideoId).maybeSingle();
          if (videoError) throw videoError;
          if (!video) { setError("La vidéo d’origine n’est plus disponible."); return; }
          const { data: profile } = await supabase.from("profiles").select("username,avatar_url,full_name,artist_status").eq("id", video.user_id).maybeSingle();
          if (cancelled) return;
          setVideos([{ ...video, profiles: profile }]);
          if (profile?.artist_status === "approved") setArtistProfileId(video.user_id);
          setSound({ id: "original", title: "Son original", artist: profile?.username ? "@" + profile.username : profile?.full_name || "Créateur Moshi", audio_url: null, duration: null, usage_count: 1 });
          return;
        }
        const [{ data: soundData, error: soundError }, { data: videoData, error: videosError }] = await Promise.all([
          supabase.from("sounds").select("id,title,artist,audio_url,duration,usage_count").eq("id", soundId).maybeSingle(),
          supabase.from("videos").select("id,user_id,caption,thumbnail_url,like_count,created_at").eq("sound_id", soundId).eq("status", "published").order("created_at", { ascending: false }).limit(60),
        ]);
        if (soundError) throw soundError;
        if (videosError) throw videosError;
        if (!soundData) { setError("Ce son n’est plus disponible."); return; }
        const rows = videoData || [];
        const ids = [...new Set(rows.map(video => video.user_id))];
        const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,username,avatar_url,full_name,artist_status").in("id", ids) : { data: [] };
        const profileMap = new Map((profiles || []).map(profile => [profile.id, profile]));
        if (cancelled) return;
        setSound(soundData);
        setVideos(rows.map(video => ({ ...video, profiles: profileMap.get(video.user_id) || null })));
        setArtistProfileId(rows.find(video => profileMap.get(video.user_id)?.artist_status === "approved")?.user_id || null);
        if (auth.user) {
          const { data: fav } = await supabase.from("sound_favorites").select("sound_id").eq("sound_id", soundId).eq("user_id", auth.user.id).maybeSingle();
          if (!cancelled) setFavorite(!!fav);
        }
      } catch (loadError) {
        console.error("Chargement de la page son :", loadError);
        if (!cancelled) setError("Impossible de charger ce son pour le moment.");
      } finally { if (!cancelled) setLoading(false); }
    }
    if (soundId !== "original" || originalVideoId) void load();
    return () => { cancelled = true; };
  }, [supabase, soundId, originalVideoId]);

  const toggleFavorite = useCallback(async () => {
    if (!sound || sound.id === "original" || busy) return;
    if (!userId) { router.push("/auth/login"); return; }
    const previous = favorite;
    setBusy(true); setFavorite(!previous);
    try {
      const result = previous
        ? await supabase.from("sound_favorites").delete().eq("sound_id", sound.id).eq("user_id", userId)
        : await supabase.from("sound_favorites").insert({ sound_id: sound.id, user_id: userId });
      if (result.error) throw result.error;
    } catch (favoriteError) {
      console.error("Favori du son :", favoriteError);
      setFavorite(previous); setError("Impossible de modifier ce favori. Réessaie.");
    } finally { setBusy(false); }
  }, [sound, busy, userId, favorite, router, supabase]);

  const useSound = () => {
    if (sound && sound.id !== "original") router.push("/create?soundId=" + encodeURIComponent(sound.id));
    else router.push("/create");
  };

  return (
    <main className="min-h-[100dvh] bg-[#09090d] pb-[calc(104px+env(safe-area-inset-bottom))] text-white">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/10 bg-[#09090d]/95 px-4 py-3 pt-[calc(12px+env(safe-area-inset-top))] backdrop-blur-xl">
        <button type="button" onClick={() => router.back()} aria-label="Retour" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><ArrowLeft size={21}/></button>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[.18em] text-white/45">Moshi · Son</p><h1 className="truncate text-base font-extrabold">{sound?.title || "Découvrir le son"}</h1></div>
        <button type="button" onClick={() => { if (navigator.share && sound) void navigator.share({ title: sound.title, url: window.location.href }).catch(() => undefined); else if (sound) void navigator.clipboard?.writeText(window.location.href); }} aria-label="Partager le son" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Share2 size={18}/></button>
      </header>

      {loading ? <div className="flex min-h-[55vh] items-center justify-center"><span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-pink-400"/></div> : error && !sound ? <div className="px-6 py-20 text-center text-sm text-white/65">{error}</div> : sound ? <>
        <section className="px-5 pb-6 pt-7">
          <div className="flex items-center gap-4">
            <div className="relative flex h-24 w-24 shrink-0 animate-[spin_9s_linear_infinite] items-center justify-center overflow-hidden rounded-full border-[5px] border-white/15 bg-gradient-to-br from-violet-600 via-pink-500 to-sky-500 shadow-[0_0_35px_rgba(217,70,239,.18)]"><span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#17151d]"><Music2 size={34}/></span></div>
            <div className="min-w-0 flex-1"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-pink-300">Son utilisé sur Moshi</p><h2 className="mt-1 text-xl font-black leading-tight">{sound.title}</h2><p className="mt-1 truncate text-sm text-white/60">{sound.artist || "Créateur Moshi"}</p><p className="mt-2 text-xs text-white/45">{Number(sound.usage_count || videos.length).toLocaleString("fr-FR")} utilisations{sound.duration ? " · " + Math.floor(sound.duration / 60) + ":" + String(sound.duration % 60).padStart(2, "0") : ""}</p></div>
          </div>
          {sound.audio_url && <audio controls preload="none" src={sound.audio_url} className="mt-5 w-full"/>}
          {artistProfileId && <Link href={"/profile/" + artistProfileId} className="mt-3 inline-flex items-center gap-2 rounded-full border border-pink-300/20 bg-pink-400/10 px-3 py-2 text-xs font-bold text-pink-200"><Sparkles size={14}/> Voir le profil Artiste</Link>}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => void toggleFavorite()} disabled={busy || sound.id === "original"} className="flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[.07] px-4 py-3 text-sm font-bold disabled:opacity-50"><Bookmark size={17} className={favorite ? "fill-pink-400 text-pink-400" : ""}/>{favorite ? "Ajouté" : "Favoris"}{favorite && <Check size={15}/>}</button>
            <button type="button" onClick={useSound} disabled={sound.id === "original"} className="flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 py-3 text-sm font-extrabold disabled:opacity-50"><Plus size={18}/>Utiliser ce son</button>
          </div>
          {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
        </section>
        <div className="border-t border-white/10 px-4 pt-5">
          <div className="mb-4 flex items-end justify-between"><div><h3 className="text-lg font-extrabold">Vidéos avec ce son</h3><p className="mt-1 text-xs text-white/45">{videos.length} vidéo(s) publiée(s)</p></div><span className="text-xs font-semibold text-white/45">Récent</span></div>
          {videos.length ? <div className="grid grid-cols-3 gap-1.5">{videos.map(video => <button key={video.id} type="button" onClick={() => setActiveVideo(video)} className="relative aspect-[3/4] overflow-hidden rounded-lg bg-white/10 text-left">{video.thumbnail_url ? <Image src={video.thumbnail_url.startsWith("thumbnails/" + video.user_id + "/") ? "/api/videos/" + encodeURIComponent(video.id) + "?thumbnail=1" : video.thumbnail_url} alt="" fill unoptimized className="object-cover" sizes="33vw"/> : <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-violet-900/70 via-pink-900/50 to-sky-900/70"><Music2 size={28} className="text-white/70"/></span>}<span className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent"/><span className="absolute bottom-2 left-2 flex items-center gap-1 text-[10px] font-bold"><Play size={11} fill="currentColor"/>{Number(video.like_count || 0).toLocaleString("fr-FR")}</span></button>)}</div> : <div className="rounded-2xl border border-white/10 bg-white/[.04] px-5 py-10 text-center"><Music2 className="mx-auto mb-3 text-white/40" size={28}/><p className="text-sm font-semibold">Aucune vidéo pour le moment</p><p className="mt-1 text-xs text-white/45">Sois le premier à utiliser ce son.</p></div>}
        </div>
      </> : null}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#09090d]/95 px-4 pt-3 backdrop-blur-xl" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <button type="button" onClick={useSound} disabled={!sound || sound.id === "original"} className="mx-auto flex w-full max-w-lg items-center justify-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 py-4 text-sm font-extrabold shadow-lg disabled:opacity-50"><Plus size={19}/> Utiliser ce son</button>
      </div>

      {activeVideo && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-3" onClick={() => setActiveVideo(null)}><div className="relative h-full max-h-[85dvh] w-full max-w-md" onClick={event => event.stopPropagation()}><button type="button" onClick={() => setActiveVideo(null)} className="absolute right-2 top-2 z-10 rounded-full bg-black/60 px-3 py-2 text-sm font-bold">Fermer</button><video src={"/api/videos/" + encodeURIComponent(activeVideo.id)} poster={activeVideo.thumbnail_url || undefined} controls autoPlay playsInline className="h-full w-full rounded-xl object-contain"/></div></div>}
    </main>
  );
}
