"use client";
import Link from "next/link";
import {ArrowLeft,Radio} from "lucide-react";
import HomeFeed from "@/components/home/HomeFeed";
export default function LiveDiscoverPage(){
 return <main className="relative h-[100dvh] overflow-hidden bg-black text-white">
  <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-28 bg-gradient-to-b from-black/60 to-transparent"/>
  <header className="fixed inset-x-0 top-0 z-50 flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+10px)]">
   <Link href="/" aria-label="Retour à l’Accueil" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><ArrowLeft size={20}/></Link>
   <h1 className="flex items-center gap-2 text-base font-extrabold"><Radio size={18} className="text-rose-400"/> Lives en cours</h1>
  </header>
  <HomeFeed mode="live"/>
 </main>;
}
