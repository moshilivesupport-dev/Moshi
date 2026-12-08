"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Search, Hash, TrendingUp, Flame, Video, X, Play, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import VerifiedBadge from "@/components/ui/VerifiedBadge";

interface TrendingHashtag {
  id: string;
  tag: string;
  usage_count: number;
  recent_video_count: number;
  last_used_at: string | null;
}
interface SearchProfile {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  role?: string | null;
}
interface SearchVideo {
  id: string;
  caption: string | null;
  thumbnail_url: string | null;
  user_id: string;
  like_count: number | null;
  profiles?: SearchProfile | null;
}

type SearchTab = "all" | "accounts" | "videos" | "hashtags";

export default function SearchPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SearchTab>("all");
  const [hashtags, setHashtags] = useState<TrendingHashtag[]>([]);
  const [profiles, setProfiles] = useState<SearchProfile[]>([]);
  const [videos, setVideos] = useState<SearchVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const normalizedQuery = query.trim().replace(/^#/, "");
  const formatCount = (value: number | null | undefined) =>
    new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value) || 0);

  const loadTrending = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data, error: queryError } = await supabase
        .from("trending_hashtags")
        .select("id,tag,usage_count,recent_video_count,last_used_at")
        .gt("usage_count", 0)
        .order("recent_video_count", { ascending: false })
        .order("usage_count", { ascending: false })
        .limit(30);
      if (queryError) throw queryError;
      setHashtags((data || []) as TrendingHashtag[]);
    } catch (err) {
      console.error("Chargement des tendances :", err);
      setError("Impossible de charger les tendances pour le moment.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!normalizedQuery) {
      setProfiles([]);
      setVideos([]);
      void loadTrending();
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const term = normalizedQuery.replace(/[%_]/g, "");
        const [usernameResult, nameResult, videoResult, hashtagResult] = await Promise.all([
          tab === "videos" || tab === "hashtags" ? Promise.resolve({ data: [], error: null }) :
            supabase.from("profiles").select("id,username,full_name,avatar_url,is_verified,role").ilike("username", `%${term}%`).limit(12),
          tab === "videos" || tab === "hashtags" ? Promise.resolve({ data: [], error: null }) :
            supabase.from("profiles").select("id,username,full_name,avatar_url,is_verified,role").ilike("full_name", `%${term}%`).limit(12),
          tab === "accounts" || tab === "hashtags" ? Promise.resolve({ data: [], error: null }) :
            supabase.from("videos").select("id,caption,thumbnail_url,user_id,like_count").eq("status", "published").eq("is_public", true).is("product_id", null).ilike("caption", `%${term}%`).order("created_at", { ascending: false }).limit(12),
          tab === "accounts" || tab === "videos" ? Promise.resolve({ data: [], error: null }) :
            supabase.rpc("search_hashtags", { p_query: term, p_limit: 12 }),
        ]);
        if (usernameResult.error) throw usernameResult.error;
        if (nameResult.error) throw nameResult.error;
        if (videoResult.error) throw videoResult.error;
        if (hashtagResult.error) throw hashtagResult.error;

        const profileMap = new Map<string, SearchProfile>();
        for (const item of [...(usernameResult.data || []), ...(nameResult.data || [])] as SearchProfile[]) profileMap.set(item.id, item);
        const foundVideos = (videoResult.data || []) as SearchVideo[];
        const authorIds = [...new Set(foundVideos.map(item => item.user_id).filter(Boolean))];
        let authors: SearchProfile[] = [];
        if (authorIds.length) {
          const { data, error: authorError } = await supabase.from("profiles").select("id,username,full_name,avatar_url,is_verified,role").in("id", authorIds);
          if (authorError) throw authorError;
          authors = (data || []) as SearchProfile[];
        }
        const authorMap = new Map(authors.map(author => [author.id, author]));
        if (!active) return;
        setProfiles([...profileMap.values()]);
        setVideos(foundVideos.map(item => ({ ...item, profiles: authorMap.get(item.user_id) || null })));
        setHashtags((hashtagResult.data || []) as TrendingHashtag[]);
      } catch (err) {
        console.error("Recherche Moshi :", err);
        if (active) {
          setProfiles([]);
          setVideos([]);
          setHashtags([]);
          setError("La recherche n’a pas pu aboutir. Réessaie dans un instant.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalizedQuery, tab, supabase, loadTrending]);

  const openHashtag = (tag: string) => router.push(`/hashtag/${encodeURIComponent(tag)}`);
  const tabs: { id: SearchTab; label: string }[] = [
    { id: "all", label: "Tout" },
    { id: "accounts", label: "Comptes" },
    { id: "videos", label: "Vidéos" },
    { id: "hashtags", label: "Hashtags" },
  ];

  const visibleProfiles = tab === "videos" || tab === "hashtags" ? [] : profiles;
  const visibleVideos = tab === "accounts" || tab === "hashtags" ? [] : videos;
  const visibleHashtags = tab === "accounts" || tab === "videos" ? [] : hashtags;
  const hasResults = visibleProfiles.length + visibleVideos.length + visibleHashtags.length > 0;

  return (
    <main className="min-h-[100dvh] bg-[#09090B] pb-[calc(32px+env(safe-area-inset-bottom))] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur-xl">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center gap-3 pb-3">
            <button type="button" onClick={() => router.back()} aria-label="Retour" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><ArrowLeft size={21}/></button>
            <h1 className="text-xl font-extrabold">Recherche</h1>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-black focus-within:ring-2 focus-within:ring-[#B36BFA]">
            <Search size={20} className="shrink-0 text-gray-500"/>
            <input autoFocus type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher des comptes, vidéos, hashtags" aria-label="Rechercher sur Moshi" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-gray-500"/>
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Effacer" className="text-gray-500"><X size={19}/></button>}
          </div>
          <div className="mt-3 flex gap-5 overflow-x-auto" role="tablist" aria-label="Types de résultats">
            {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} className={`shrink-0 border-b-2 px-1 pb-2 text-sm font-semibold ${tab === item.id ? "border-white text-white" : "border-transparent text-white/50"}`}>{item.label}</button>)}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-5">
        {!normalizedQuery && <section className="mb-6">
          <div className="mb-4 flex items-center gap-2"><Flame size={19} className="text-pink-400"/><h2 className="text-base font-bold">Découvrir les tendances</h2></div>
          <Link href="/hashtag/trending" className="mb-5 flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#512B78] via-[#773A83] to-[#244D78] p-4">
            <div><p className="font-bold">Les hashtags du moment</p><p className="mt-1 text-xs text-white/70">Explore les sujets populaires sur Moshi</p></div><TrendingUp size={24}/>
          </Link>
          <h3 className="mb-3 text-sm font-bold text-white/80">Hashtags populaires</h3>
        </section>}

        {normalizedQuery && <p className="mb-4 text-xs text-white/50">Résultats pour « {query} »</p>}
        {loading ? <div className="flex min-h-[28vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-purple-500 border-t-transparent"/></div> :
          error ? <div className="rounded-xl bg-red-500/10 p-4 text-center text-sm text-red-200">{error}<button type="button" onClick={() => normalizedQuery ? setQuery(value => value) : void loadTrending()} className="ml-2 underline">Réessayer</button></div> :
          !hasResults ? <div className="flex min-h-[25vh] flex-col items-center justify-center text-center"><Search size={34} className="mb-3 text-white/30"/><p className="font-semibold">Aucun résultat</p><p className="mt-1 text-sm text-white/45">Essaie un autre nom, une vidéo ou un hashtag.</p></div> :
          <div className="space-y-7">
            {visibleProfiles.length > 0 && <section><div className="mb-3 flex items-center gap-2"><Users size={17} className="text-white/60"/><h2 className="font-bold">Comptes</h2></div><div className="space-y-1">{visibleProfiles.map(profile => <Link key={profile.id} href={`/profile/${profile.id}`} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-white/[0.06]">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white/10">{profile.avatar_url ? <img src={profile.avatar_url} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center font-bold">{(profile.username || profile.full_name || "M").slice(0,1).toUpperCase()}</div>}</div>
              <div className="min-w-0"><div className="flex items-center gap-1.5"><span className="truncate text-sm font-bold">{profile.full_name || profile.username || "Utilisateur"}</span>{(profile.is_verified || profile.role === "admin") && <VerifiedBadge size={17} />}</div><p className="truncate text-xs text-white/50">@{profile.username || "utilisateur"}</p></div>
            </Link>)}</div></section>}
            {visibleVideos.length > 0 && <section><div className="mb-3 flex items-center gap-2"><Video size={17} className="text-white/60"/><h2 className="font-bold">Vidéos</h2></div><div className="grid grid-cols-3 gap-2">{visibleVideos.map(video => <Link key={video.id} href={`/videos/${video.id}`} className="relative aspect-[3/4] overflow-hidden rounded-lg bg-white/10">{video.thumbnail_url ? <img src={video.thumbnail_url} alt="" className="absolute inset-0 h-full w-full object-cover"/> : <div className="absolute inset-0 flex items-center justify-center"><Play size={28}/></div>}<div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2"><p className="line-clamp-2 text-[11px] font-semibold">{video.caption || "Vidéo Moshi"}</p><p className="mt-1 text-[10px] text-white/70">@{video.profiles?.username || "moshi"} · {formatCount(video.like_count)} j’aime</p></div></Link>)}</div></section>}
            {visibleHashtags.length > 0 && <section><div className="mb-3 flex items-center gap-2"><Hash size={17} className="text-white/60"/><h2 className="font-bold">Hashtags</h2></div><div className="space-y-1">{visibleHashtags.map((item,index) => <button key={item.id} type="button" onClick={() => openHashtag(item.tag)} className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-white/[0.06]"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-lg font-bold text-white/70">#</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">#{item.tag}</span><span className="text-xs text-white/45">{formatCount(item.usage_count)} vidéos</span></span>{!normalizedQuery && index < 3 && <span className="text-[10px] font-bold text-pink-300">TENDANCE</span>}</button>)}</div></section>}
          </div>}
      </div>
    </main>
  );
}
