"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Bookmark, BookmarkCheck, Heart, MessageCircle, Music2, Play, Plus, Share2, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CommentsSheet from "@/components/video/CommentsSheet";
import SendToSheet from "@/components/video/SendToSheet";
import ArtistBadge from "@/components/ui/ArtistBadge";
import VideoWatermark from "@/components/video/VideoWatermark";

type Sound = { id: string; title: string; artist: string | null; audio_url: string; duration: number | null; usage_count: number | null; user_id?: string | null };
type OriginalVideo = {
  id: string;
  url: string;
  thumbnail_url: string | null;
  caption: string | null;
  view_count: number;
  like_count: number;
  comment_count: number;
  share_count: number;
  user_id: string;
  allow_download: boolean;
  allow_share: boolean;
  profiles: { username: string | null; full_name: string | null; avatar_url: string | null; artist_status?: string | null } | null;
};

function compactCount(value: number) {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(Math.max(0, value || 0));
}

export default function SoundPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [sound, setSound] = useState<Sound | null>(null);
  const [videos, setVideos] = useState<OriginalVideo[]>([]);
  const [usageCount, setUsageCount] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeVideo, setActiveVideo] = useState<OriginalVideo | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [artistProfileId, setArtistProfileId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: soundData, error: soundError }, { data: items, error: videoError }, { count: uses }, { data: auth }] = await Promise.all([
      supabase.from("sounds").select("id,title,artist,audio_url,duration,usage_count,user_id").eq("id", params.id).maybeSingle(),
      supabase.from("videos").select("id,url,thumbnail_url,caption,view_count,like_count,comment_count,share_count,user_id,allow_download,allow_share").eq("sound_id", params.id).eq("status", "published").eq("is_public", true).is("product_id", null).order("created_at", { ascending: false }).limit(60),
      supabase.from("videos").select("id", { count: "exact", head: true }).eq("sound_id", params.id).eq("status", "published").eq("is_public", true).is("product_id", null),
      supabase.auth.getUser(),
    ]);
    if (soundError) console.error("Chargement son :", soundError);
    if (videoError) console.error("Vidéos associées au son :", videoError);
    const user = auth.user;
    setUserId(user?.id || null);
    setSound(soundData as Sound | null);
    const baseRows = (items || []) as Omit<OriginalVideo, "profiles">[];
    const ownerIds = [...new Set([...baseRows.map(video => video.user_id), ...(soundData?.user_id ? [soundData.user_id] : [])])];
    const { data: profileRows, error: profileError } = ownerIds.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url,artist_status").in("id", ownerIds)
      : { data: [], error: null };
    if (profileError) console.error("Profils des vidéos du son :", profileError);
    const profileById = new Map((profileRows || []).map(profile => [profile.id, profile]));
    const rows = baseRows.map(video => ({ ...video, profiles: profileById.get(video.user_id) || null })) as OriginalVideo[];
    setVideos(rows);
    setArtistProfileId((soundData?.user_id && profileById.get(soundData.user_id)?.artist_status === "approved" ? soundData.user_id : null) || rows.find(video => video.profiles?.artist_status === "approved")?.user_id || null);
    setUsageCount(uses ?? Number(soundData?.usage_count || 0));
    if (user) {
      const [{ data: favorite }, { data: likes }] = await Promise.all([
        supabase.from("sound_favorites").select("sound_id").eq("sound_id", params.id).eq("user_id", user.id).maybeSingle(),
        rows.length ? supabase.from("video_likes").select("video_id").eq("user_id", user.id).in("video_id", rows.map(video => video.id)) : Promise.resolve({ data: [] as { video_id: string }[] }),
      ]);
      setIsFavorite(!!favorite);
      setLiked(Object.fromEntries((likes || []).map(row => [row.video_id, true])));
    } else {
      setIsFavorite(false);
      setLiked({});
    }
    setLoading(false);
  }, [params.id, supabase]);

  useEffect(() => { void load(); }, [load]);

  const toggleFavorite = async () => {
    if (!userId) { router.push("/auth/login"); return; }
    if (busy) return;
    setBusy("favorite");
    setError("");
    const previous = isFavorite;
    setIsFavorite(!previous);
    try {
      const result = previous
        ? await supabase.from("sound_favorites").delete().eq("sound_id", params.id).eq("user_id", userId)
        : await supabase.from("sound_favorites").upsert({ sound_id: params.id, user_id: userId }, { onConflict: "sound_id,user_id", ignoreDuplicates: true });
      if (result.error) throw result.error;
    } catch (e) {
      console.error("Favori du son :", e);
      setIsFavorite(previous);
      setError("Impossible de modifier ce favori. Réessaie.");
    } finally { setBusy(""); }
  };

  const toggleLike = async (video: OriginalVideo) => {
    if (!userId) { router.push("/auth/login"); return; }
    if (busy) return;
    const previous = !!liked[video.id];
    setBusy("like:" + video.id);
    setLiked(state => ({ ...state, [video.id]: !previous }));
    setVideos(state => state.map(item => item.id === video.id ? { ...item, like_count: Math.max(0, item.like_count + (previous ? -1 : 1)) } : item));
    try {
      const result = previous
        ? await supabase.from("video_likes").delete().eq("video_id", video.id).eq("user_id", userId)
        : await supabase.from("video_likes").upsert({ video_id: video.id, user_id: userId }, { onConflict: "video_id,user_id", ignoreDuplicates: true });
      if (result.error) throw result.error;
    } catch (e) {
      console.error("J'aime vidéo :", e);
      setLiked(state => ({ ...state, [video.id]: previous }));
      setVideos(state => state.map(item => item.id === video.id ? { ...item, like_count: Math.max(0, item.like_count + (previous ? 1 : -1)) } : item));
      setError("Impossible d'enregistrer ton J'aime. Réessaie.");
    } finally { setBusy(""); }
  };

  const refreshCommentCount = async (videoId: string) => {
    const { data, error: countError } = await supabase.from("videos").select("comment_count").eq("id", videoId).maybeSingle();
    if (countError) { console.error("Compteur commentaires :", countError); return; }
    setVideos(state => state.map(item => item.id === videoId ? { ...item, comment_count: Number(data?.comment_count || 0) } : item));
    setActiveVideo(state => state?.id === videoId ? { ...state, comment_count: Number(data?.comment_count || 0) } : state);
  };

  const openShare = (video: OriginalVideo) => { setActiveVideo(video); setShowShare(true); };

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
          <div className="mt-3 flex items-center justify-center gap-4 text-xs text-gray-500"><span>{compactCount(usageCount)} utilisations</span></div>
          {sound.audio_url && <audio controls preload="none" src={sound.audio_url} className="mx-auto mt-4 w-full max-w-sm"/>}
          {artistProfileId && <Link href={"/profile/" + artistProfileId} className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full border border-pink-200 bg-pink-50 px-3 py-2 text-xs font-bold text-pink-700"><Sparkles size={14}/> Profil Artiste</Link>}
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => void toggleFavorite()} disabled={!!busy} aria-pressed={isFavorite} className={"inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50 " + (isFavorite ? "bg-violet-100 text-violet-700" : "bg-gray-100 text-gray-800")}>
              {isFavorite ? <BookmarkCheck size={18}/> : <Bookmark size={18}/>}
              {isFavorite ? "Dans mes favoris" : "Ajouter aux favoris"}
            </button>
            <button type="button" onClick={() => router.push("/create?soundId=" + encodeURIComponent(sound.id))} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 py-2.5 text-sm font-bold text-white">
              <Plus size={18}/> Utiliser ce son
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-xs text-rose-600">{error}</p>}
        </section>
      ) : !loading ? <p className="rounded-2xl bg-white p-5 text-sm text-gray-500">Ce son n’est plus disponible.</p> : null}

      <h2 className="mb-3 mt-6 text-lg font-extrabold">Vidéos avec ce son</h2>
      {loading ? <p className="py-10 text-center text-sm text-gray-500">Chargement…</p> : videos.length === 0 ? <p className="rounded-2xl bg-white p-5 text-sm text-gray-500">Aucune vidéo publiée avec ce son.</p> : (
        <div className="grid grid-cols-2 gap-3">
          {videos.map(video => {
            const creator = video.profiles?.username || video.profiles?.full_name || "Créateur Moshi";
            return <article key={video.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
              <button type="button" onClick={() => router.push("/videos/" + video.id)} className="relative block aspect-[9/16] w-full overflow-hidden bg-gray-900 text-left">
                {video.thumbnail_url ? <img src={video.thumbnail_url} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-white"><Play/></div>}
                <span className="absolute inset-0 flex items-center justify-center bg-black/10 text-white"><Play size={30} fill="currentColor"/></span>
                <VideoWatermark username={video.profiles?.username} className="bottom-9 right-2" />
                <span className="absolute bottom-2 left-2 text-[10px] font-bold text-white drop-shadow">{compactCount(video.view_count)} vues</span>
              </button>
              <div className="p-3">
                <p className="flex items-center gap-1 truncate text-xs font-bold text-gray-800">@{creator} {video.profiles?.artist_status === "approved" && <ArtistBadge size="sm" />}</p>
                {video.caption && <p className="mt-1 line-clamp-2 text-xs text-gray-500">{video.caption}</p>}
                <div className="mt-3 flex items-center justify-between gap-1">
                  <button type="button" onClick={() => void toggleLike(video)} disabled={!!busy} aria-pressed={!!liked[video.id]} aria-label="J'aime" className="flex items-center gap-1 text-xs font-semibold text-gray-700 disabled:opacity-50"><Heart size={19} className={liked[video.id] ? "fill-rose-500 text-rose-500" : ""}/>{compactCount(video.like_count)}</button>
                  <button type="button" onClick={() => { setActiveVideo(video); setShowComments(true); }} aria-label="Commenter" className="flex items-center gap-1 text-xs font-semibold text-gray-700"><MessageCircle size={19}/>{compactCount(video.comment_count)}</button>
                  <button type="button" onClick={() => openShare(video)} aria-label="Partager, republier, télécharger, duo ou collage" className="flex items-center gap-1 text-xs font-semibold text-gray-700"><Share2 size={19}/></button>
                </div>
              </div>
            </article>;
          })}
        </div>
      )}
      {showComments && activeVideo && <CommentsSheet videoId={activeVideo.id} onCommentAdded={() => void refreshCommentCount(activeVideo.id)} onClose={() => { setShowComments(false); void refreshCommentCount(activeVideo.id); }}/>}
      {showShare && activeVideo && <SendToSheet videoId={activeVideo.id} videoUrl={activeVideo.url} creatorUsername={activeVideo.profiles?.username || "moshi"} allowDownload={activeVideo.allow_download === true} isOwner={activeVideo.user_id === userId} onClose={() => setShowShare(false)} onShared={() => setVideos(state => state.map(item => item.id === activeVideo.id ? { ...item, share_count: item.share_count + 1 } : item))} onHide={() => setVideos(state => state.filter(item => item.id !== activeVideo.id))}/>}
    </main>
  );
}
