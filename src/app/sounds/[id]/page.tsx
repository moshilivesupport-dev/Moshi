"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Bookmark, BookmarkCheck, Music2, Play, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Sound = { id: string; title: string; artist: string | null; audio_url: string; duration: number | null; usage_count: number | null };
type Video = { id: string; thumbnail_url: string | null; caption: string | null; view_count: number };

function compactCount(value: number) {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(Math.max(0, value));
}

export default function SoundPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [sound, setSound] = useState<Sound | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const [usageCount, setUsageCount] = useState(0);
  const [favoriteCount, setFavoriteCount] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: soundData, error: soundError }, { data: items, error: videoError }, { count: uses, error: countError }, { count: favorites, error: favoriteCountError }, { data: auth }] = await Promise.all([
      supabase.from("sounds").select("id,title,artist,audio_url,duration,usage_count").eq("id", params.id).maybeSingle(),
      supabase.from("videos").select("id,thumbnail_url,caption,view_count").eq("sound_id", params.id).eq("status", "published").eq("is_public", true).is("product_id", null).order("created_at", { ascending: false }).limit(60),
      supabase.from("videos").select("id", { count: "exact", head: true }).eq("sound_id", params.id).eq("status", "published").eq("is_public", true),
      supabase.from("sound_favorites").select("sound_id", { count: "exact", head: true }).eq("sound_id", params.id),
      supabase.auth.getUser(),
    ]);
    if (soundError) console.error("Chargement son :", soundError);
    if (videoError) console.error("Vidéos associées au son :", videoError);
    if (countError) console.error("Compteur d'utilisations :", countError);
    if (favoriteCountError) console.error("Compteur de favoris :", favoriteCountError);
    setSound(soundData as Sound | null);
    setVideos((items || []) as Video[]);
    setUsageCount(uses ?? Number(soundData?.usage_count || 0));
    setFavoriteCount(favorites ?? 0);
    const user = auth.data?.user;
    setUserId(user?.id || null);
    if (user) {
      const { data, error: favoriteError } = await supabase.from("sound_favorites").select("sound_id").eq("sound_id", params.id).eq("user_id", user.id).maybeSingle();
      if (favoriteError) console.error("État favori du son :", favoriteError);
      setIsFavorite(!!data);
    } else setIsFavorite(false);
    setLoading(false);
  }, [params.id, supabase]);

  useEffect(() => { void load(); }, [load]);

  const toggleFavorite = async () => {
    if (!userId) { router.push("/auth/login"); return; }
    if (busy) return;
    setBusy(true);
    setError("");
    const previous = isFavorite;
    setIsFavorite(!previous);
    setFavoriteCount(value => Math.max(0, value + (previous ? -1 : 1)));
    try {
      const result = previous
        ? await supabase.from("sound_favorites").delete().eq("sound_id", params.id).eq("user_id", userId)
        : await supabase.from("sound_favorites").insert({ sound_id: params.id, user_id: userId });
      if (result.error) throw result.error;
    } catch (e) {
      console.error("Favori du son :", e);
      setIsFavorite(previous);
      setFavoriteCount(value => Math.max(0, value + (previous ? 1 : -1)));
      setError("Impossible de modifier ce favori. Réessaie.");
    } finally { setBusy(false); }
  };

  return (
    <main className="min-h-[100dvh] bg-[#f7f5fb] px-4 pb-24 pt-[calc(env(safe-area-inset-top)+16px)] text-gray-900">
      <header className="mb-5 flex items-center gap-3">
        <Link href="/" className="flex h-10 w-10 items-center justify-center rounded-full bg-white"><ArrowLeft size={19}/></Link>
        <h1 className="text-lg font-extrabold">Son Moshi</h1>
      </header>
      {sound ? (
        <section className="rounded-3xl bg-white p-5 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-24 w-24 animate-[spin_8s_linear_infinite] items-center justify-center rounded-full border-8 border-purple-100 bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400 text-white"><Music2 size={34}/></div>
          <h2 className="text-xl font-extrabold">{sound.title}</h2>
          <p className="mt-1 text-sm text-gray-500">{sound.artist || "Créateur Moshi"}</p>
          <div className="mt-3 flex items-center justify-center gap-4 text-xs text-gray-500">
            <span>{compactCount(usageCount)} utilisations</span>
            <span>{compactCount(favoriteCount)} favoris</span>
          </div>
          {sound.audio_url && <audio controls preload="none" src={sound.audio_url} className="mx-auto mt-4 w-full max-w-sm"/>}
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => void toggleFavorite()} disabled={busy} aria-pressed={isFavorite} className={"inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50 " + (isFavorite ? "bg-violet-100 text-violet-700" : "bg-gray-100 text-gray-800")}>
              {isFavorite ? <BookmarkCheck size={18}/> : <Bookmark size={18}/>}
              {isFavorite ? "Dans mes favoris" : "Ajouter aux favoris"}
            </button>
            <Link href={"/create? soundId=" + encodeURIComponent(sound.id)} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 py-2.5 text-sm font-bold text-white">
              <Plus size={18}/> Utiliser ce son
            </Link>
          </div>
          {error && <p role="alert" className="mt-3 text-xs text-rose-600">{error}</p>}
        </section>
      ) : !loading ? <p className="rounded-2xl bg-white p-5 text-sm text-gray-500">Ce son n’est plus disponible.</p> : null}
      <h2 className="mb-3 mt-6 text-lg font-extrabold">Vidéos avec ce son</h2>
      {loading ? <p className="py-10 text-center text-sm text-gray-500">Chargement…</p> : videos.length === 0 ? <p className="rounded-2xl bg-white p-5 text-sm text-gray-500">Aucune vidéo publiée avec ce son.</p> : (
        <div className="grid grid-cols-3 gap-1">
          {videos.map(video => <Link key={video.id} href={"/videos/" + video.id} className="relative aspect-[9/16] overflow-hidden rounded-xl bg-gray-900">
            {video.thumbnail_url ? <img src={video.thumbnail_url} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-white"><Play/></div>}
            <span className="absolute bottom-1 left-1 text-[10px] font-bold text-white drop-shadow">{video.view_count.toLocaleString("fr-FR")} vues</span>
          </Link>)}
        </div>
      )}
    </main>
  );
}
