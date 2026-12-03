"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Search, Tv2 } from "lucide-react";
import HomeFeed from "@/components/home/HomeFeed";
import { createClient } from "@/lib/supabase/client";

type Tab = "community" | "following" | "forYou";

const tabs: {id:Tab; label:string}[] = [
  {id:"community",label:"Communauté"},
  {id:"following",label:"Suivis"},
  {id:"forYou",label:"Pour toi"},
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
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-32 bg-gradient-to-b from-white/95 via-white/60 to-transparent"/>
      <header className="fixed inset-x-0 top-0 z-50 flex items-center justify-between px-3 pt-[calc(env(safe-area-inset-top)+8px)]">
        <Link href="/" aria-label="Accueil MOSHI" className="flex h-10 min-w-0 shrink-0 items-center">
          <Image
            src="/brand/moshi-logo.jpg"
            alt="Moshi"
            width={116}
            height={40}
            priority
            className="h-8 w-auto object-contain sm:h-9"
          />
        </Link>
        <nav aria-label="Fil vidéo" className="flex min-w-0 items-center justify-center gap-4 rounded-full bg-white/85 px-3 py-2 shadow-sm backdrop-blur-md sm:gap-6">
          {tabs.map(tab=><button key={tab.id} type="button" onClick={()=>setActiveTab(tab.id)} className={`relative whitespace-nowrap pb-2 text-[13px] sm:text-sm transition ${activeTab===tab.id?"font-extrabold text-gray-900":"font-semibold text-gray-500"}`}>
            {tab.label}{tab.id === "following" && hasNewFollowing && <span className="absolute -right-2 top-0 h-2 w-2 rounded-full bg-red-500" />}
            {activeTab===tab.id&&<span className="moshi-gradient absolute inset-x-0 -bottom-px h-[3px] rounded-full"/>}
          </button>)}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link href="/live" aria-label="Voir les lives en cours" className="flex h-9 min-w-9 flex-col items-center justify-center rounded-xl border border-[var(--moshi-border)] bg-white/90 px-1.5 text-gray-700 shadow-sm backdrop-blur-md">
            <Tv2 size={17} className="text-moshi-purple"/><span className="text-[7px] font-black tracking-wide">LIVE</span>
          </Link>
          <Link href="/search" aria-label="Rechercher" className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--moshi-border)] bg-white/90 text-gray-700 shadow-sm backdrop-blur-md"><Search size={19}/></Link>
        </div>
      </header>
      <HomeFeed mode={activeTab}/>
    </main>
  );
}
