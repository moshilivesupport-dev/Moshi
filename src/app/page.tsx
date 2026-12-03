"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bell, Search, ShoppingBag, Sparkles } from "lucide-react";
import HomeFeed from "@/components/home/HomeFeed";
import MoshiLiveFeed from "@/components/home/MoshiLiveFeed";
import { cn } from "@/lib/utils";

type HomeTab = "Pour toi" | "Abonnements";

const categories = ["Tout", "Mode", "Beauté", "Musique", "Discussion", "Cuisine", "Maison", "Tech"];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<HomeTab>("Pour toi");
  const [activeCategory, setActiveCategory] = useState("Tout");

  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-[calc(132px+env(safe-area-inset-bottom))] text-moshi-text">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] shadow-sm backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <Image src="/brand/moshi-logo.jpg" alt="Moshi" width={116} height={40} className="h-9 w-auto object-contain" priority />
          <div className="flex items-center gap-2">
            <Link href="/search" aria-label="Rechercher" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700"><Search className="h-5 w-5" /></Link>
            <Link href="/notifications" aria-label="Notifications" className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700">
              <Bell className="h-5 w-5" /><span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-white bg-rose-500" />
            </Link>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-6">
          {(["Pour toi", "Abonnements"] as HomeTab[]).map(tab => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={cn("relative pb-1 text-sm font-bold transition-colors", activeTab === tab ? "text-gray-900" : "text-gray-400")}>
              {tab}
              {activeTab === tab && <span className="moshi-gradient absolute -bottom-px left-0 right-0 h-[3px] rounded-full" />}
            </button>
          ))}
          <Link href="/shop" className="ml-auto flex items-center gap-1.5 text-sm font-bold text-gray-500"><ShoppingBag className="h-4 w-4" /> Boutique</Link>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {categories.map(category => <button key={category} type="button" onClick={() => setActiveCategory(category)} className={cn("shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition", activeCategory === category ? "moshi-gradient text-white shadow-sm" : "bg-gray-100 text-gray-600")}>{category}</button>)}
        </div>
      </header>

      <section className="mx-auto max-w-2xl">
        {activeTab === "Pour toi" ? <MoshiLiveFeed /> : <HomeFeed mode="following" />}
      </section>
      <div className="pointer-events-none fixed bottom-[106px] right-4 z-30 hidden sm:block">
        <div className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-2 text-[10px] font-semibold text-gray-400 shadow-sm"><Sparkles className="h-3 w-3 text-purple-400" /> MOSHI LIVE</div>
      </div>
    </main>
  );
}
