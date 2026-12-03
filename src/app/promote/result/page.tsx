"use client";
import {Suspense,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {CheckCircle2,Clock3,XCircle} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
function PromotionResultContent(){
 const [reference,setReference]=useState("");const supabase=useMemo(()=>createClient(),[]);const [status,setStatus]=useState("pending_payment");const [loading,setLoading]=useState(true);
 useEffect(()=>{setReference(new URLSearchParams(window.location.search).get("reference")||"");},[]);
 useEffect(()=>{let active=true;const load=async()=>{const {data,error}=await supabase.from("video_promotions").select("status").eq("payment_reference",reference).maybeSingle();if(error)console.error("Statut paiement promotion:",error);if(active){setStatus(data?.status||"pending_payment");setLoading(false);}};if(reference)void load();else setLoading(false);const timer=window.setInterval(()=>{if(reference)void load();},5000);return()=>{active=false;window.clearInterval(timer);};},[reference,supabase]);
 const paid=status==="active"||status==="completed";const failed=status==="cancelled"||status==="rejected";
 return <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#f7f5fb] px-6 text-center"><div className="flex h-20 w-20 items-center justify-center rounded-full bg-white shadow">{loading||status==="pending_payment"?<Clock3 size={38} className="text-amber-500"/>:paid?<CheckCircle2 size={42} className="text-emerald-500"/>:<XCircle size={42} className="text-rose-500"/>}</div><h1 className="mt-5 text-2xl font-extrabold">{loading?"Vérification du paiement":paid?"Promotion activée":failed?"Paiement non confirmé":"Paiement en attente"}</h1><p className="mt-2 max-w-sm text-sm text-gray-500">{paid?"Ta vidéo participe maintenant à la diffusion sponsorisée.":failed?"Le paiement n’a pas été confirmé. Tu peux réessayer.":"La confirmation Mobile Money peut prendre quelques instants. Cette page se met à jour automatiquement."}</p><Link href="/promote" className="mt-6 rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-6 py-3 text-sm font-bold text-white">Voir mes promotions</Link><Link href="/" className="mt-3 text-sm font-semibold text-gray-500">Retour à l’Accueil</Link></main>;
}

export default function PromotionResultPage(){ return <Suspense fallback={<main className="flex min-h-[100dvh] items-center justify-center bg-[#f7f5fb] text-sm text-gray-500">Vérification du paiement…</main>}><PromotionResultContent/></Suspense>; }
