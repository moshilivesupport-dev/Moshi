"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search, Radio } from "lucide-react";
import HomeFeed from "@/components/home/HomeFeed";
import { createClient } from "@/lib/supabase/client";

type Tab = "community" | "following" | "forYou" | "artist";

const tabs: {id:Tab; label:string}[] = [
  {id:"community",label:"Communauté"},
  {id:"following",label:"Suivis"},
  {id:"forYou",label:"Pour toi"},
  {id:"artist",label:"Artiste"},
];

export default function HomePage() {
  const [activeTab,setActiveTab] = useState<Tab>("forYou");
  const [hasNewFollowing,setHasNewFollowing] = useState(false);
  const supabase = useMemo(() => createClient(), []);
  useEffect(() => {
    let active = true;
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: follows, error: followError } = await supabase.from("follows").select("following_id").eq("follower_id", user.id);
      if (followError || !follows?.length) return;
      const ids = follows.map(row => row.following_id);
      const { data: newest, error: videoError } = await supabase.from("videos").select("created_at").eq("status","published").eq("is_public",true).is("product_id",null).in("user_id",ids).order("created_at",{ascending:false}).limit(1).maybeSingle();
      if (videoError) { console.warn("Nouvelles vidéos suivies :", videoError); return; }
      const lastSeen = localStorage.getItem("moshi:following:lastSeen") || "1970-01-01T00:00:00.000Z";
      if (active) setHasNewFollowing(!!newest && new Date(newest.created_at).getTime() > new Date(lastSeen).getTime());
    };
    void check();
    return () => { active = false; };
  }, [supabase]);
  useEffect(() => {
    if (activeTab === "following") { localStorage.setItem("moshi:following:lastSeen", new Date().toISOString()); setHasNewFollowing(false); }
  }, [activeTab]);
  const touchStart = useRef<{x:number;y:number}|null>(null);
  const changeTab = useCallback((direction:number) => {
    setActiveTab(current => {
      const index=tabs.findIndex(tab=>tab.id===current);
      return tabs[Math.max(0,Math.min(tabs.length-1,index+direction))].id;
    });
  },[]);
  return (
    <main
      className="relative h-[100dvh] overflow-hidden bg-[var(--moshi-bg)] text-[var(--moshi-text)]"
      onTouchStart={event=>{const t=event.touches[0];touchStart.current={x:t.clientX,y:t.clientY};}}
      onTouchEnd={event=>{if(!touchStart.current)return;const t=event.changedTouches[0];const dx=t.clientX-touchStart.current.x;const dy=t.clientY-touchStart.current.y;if(Math.abs(dx)>75&&Math.abs(dx)>Math.abs(dy)*1.3)changeTab(dx<0?1:-1);touchStart.current=null;}}
    >
      {activeTab !== "community" && <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[120px] bg-gradient-to-b from-black/25 via-black/10 to-transparent"/>}
      <header className={`fixed inset-x-0 top-0 z-50 flex h-[calc(54px+env(safe-area-inset-top))] items-end justify-between gap-2 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+4px)] transition-colors ${activeTab === "community" ? "bg-[var(--moshi-surface)] text-[var(--moshi-text)] shadow-sm" : "bg-transparent text-white"}`}>
        <Link href="/live" aria-label="Voir les lives" className={`flex h-9 shrink-0 items-center gap-1.5 ${activeTab === "community" ? "text-[var(--moshi-text)]" : "text-white drop-shadow"}`}>
          <Radio size={21} strokeWidth={2.4}/><span className="text-[11px] font-extrabold tracking-wide">LIVE</span>
        </Link>
        <nav aria-label="Fil vidéo" className="flex min-w-0 flex-1 items-center justify-center gap-2.5 sm:gap-6">
          {tabs.map(tab=><button key={tab.id} type="button" onClick={()=>setActiveTab(tab.id)} className={`relative whitespace-nowrap pb-2 text-[13px] sm:text-sm transition ${activeTab===tab.id ? "font-extrabold opacity-100" : "font-semibold opacity-60"} ${activeTab === "community" ? "text-[var(--moshi-text)]" : "text-white drop-shadow"}`}>
            {tab.label}{tab.id === "following" && hasNewFollowing && <span className="absolute -right-2 top-0 h-2 w-2 rounded-full moshi-gradient" />}
            {activeTab===tab.id&&<span className="moshi-gradient absolute inset-x-0 -bottom-px h-[3px] rounded-full"/>}
          </button>)}
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          <Link href="/search" aria-label="Rechercher" className={`flex h-9 w-8 shrink-0 items-center justify-center ${activeTab === "community" ? "text-[var(--moshi-text)]" : "text-white drop-shadow"}`}><Search size={22}/></Link>
        </div>
      </header>
      <HomeFeed mode={activeTab}/>
    </main>
  );
}
