"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Megaphone, Eye, Heart, MousePointerClick, PauseCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Campaign = { id:string; video_id:string; budget_xof:number; duration_days:number; status:string; estimated_reach_min:number; estimated_reach_max:number; ends_at:string|null };
export default function PromotePage() {
  const params=useSearchParams();
  const videoId=params.get("video")||"";
  const supabase=useMemo(()=>createClient(),[]);
  const [budget,setBudget]=useState("5000");
  const [days,setDays]=useState("3");
  const [country,setCountry]=useState("TG");
  const [minAge,setMinAge]=useState("18");
  const [maxAge,setMaxAge]=useState("45");
  const [interests,setInterests]=useState("");
  const [campaigns,setCampaigns]=useState<Campaign[]>([]);
  const [stats,setStats]=useState<Record<string,{views:number;clicks:number;likes:number}>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const estimate=Math.max(0,Math.round((Number(budget)||0)/12));
  const load=async()=>{
    const {data,error}=await supabase.from("video_promotions").select("id,video_id,budget_xof,duration_days,status,estimated_reach_min,estimated_reach_max,ends_at").order("created_at",{ascending:false}).limit(30);
    if(error){console.error("Promotions Moshi:",error);return;}
    setCampaigns((data||[]) as Campaign[]);
    const next:Record<string,{views:number;clicks:number;likes:number}>={};
    for(const campaign of data||[]){
      const {data:events,error:eventError}=await supabase.from("video_promotion_events").select("event_type").eq("promotion_id",campaign.id);
      if(eventError){console.error("Statistiques promotion:",eventError);continue;}
      next[campaign.id]={views:events?.filter(e=>e.event_type==="view").length||0,clicks:events?.filter(e=>e.event_type==="click").length||0,likes:events?.filter(e=>e.event_type==="like").length||0};
    }
    setStats(next);
  };
  useEffect(()=>{void load();},[]);
  const submit=async()=>{
    setBusy(true);setError("");
    try{
      if(!videoId)throw new Error("Vidéo manquante. Ouvre Promouvoir depuis le menu de ta vidéo.");
      const response=await fetch("/api/promotions/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({videoId,budgetXof:Number(budget),durationDays:Number(days),country,minAge:Number(minAge),maxAge:Number(maxAge),interests:interests.split(",").map(x=>x.trim()).filter(Boolean)})});
      const result=await response.json();
      if(!response.ok||!result.paymentUrl)throw new Error(result.error||"Initialisation du paiement impossible.");
      window.location.href=result.paymentUrl;
    }catch(e){setError(e instanceof Error?e.message:"Une erreur est survenue.");setBusy(false);}
  };
  const stop=async(id:string)=>{
    const {error:updateError}=await supabase.from("video_promotions").update({status:"cancelled"}).eq("id",id);
    if(updateError){console.error("Arrêt promotion:",updateError);setError("Impossible d’arrêter cette promotion.");return;}
    await load();
  };
  return <main className="min-h-[100dvh] bg-[#f7f5fb] px-4 pb-24 pt-[calc(env(safe-area-inset-top)+18px)] text-gray-900">
    <header className="mb-6 flex items-center gap-3"><Link href="/" className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm"><ArrowLeft size={19}/></Link><div><p className="text-xs font-bold text-purple-600">MOSHI</p><h1 className="text-xl font-extrabold">Promouvoir une vidéo</h1></div></header>
    <section className="rounded-3xl bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400 text-white"><Megaphone/></span><div><h2 className="font-bold">Développe ta portée</h2><p className="text-xs text-gray-500">Paiement Mobile Money via CinetPay</p></div></div>
      <label className="mb-1 block text-sm font-semibold">Budget (FCFA)</label><input type="number" min="1000" max="2500000" step="500" value={budget} onChange={e=>setBudget(e.target.value)} className="mb-4 h-12 w-full rounded-xl border border-gray-200 px-3 font-bold"/>
      <label className="mb-1 block text-sm font-semibold">Durée</label><select value={days} onChange={e=>setDays(e.target.value)} className="mb-4 h-12 w-full rounded-xl border border-gray-200 px-3"><option value="1">1 jour</option><option value="3">3 jours</option><option value="7">7 jours</option><option value="14">14 jours</option><option value="30">30 jours</option></select>
      <label className="mb-1 block text-sm font-semibold">Pays du public</label><select value={country} onChange={e=>setCountry(e.target.value)} className="mb-4 h-12 w-full rounded-xl border border-gray-200 px-3"><option value="TG">Togo</option><option value="BJ">Bénin</option><option value="GH">Ghana</option><option value="CI">Côte d’Ivoire</option><option value="BF">Burkina Faso</option><option value="SN">Sénégal</option><option value="NG">Nigeria</option></select>
      <div className="mb-4 grid grid-cols-2 gap-3"><div><label className="mb-1 block text-sm font-semibold">Âge minimum</label><input type="number" min="18" max="100" value={minAge} onChange={e=>setMinAge(e.target.value)} className="h-11 w-full rounded-xl border border-gray-200 px-3"/></div><div><label className="mb-1 block text-sm font-semibold">Âge maximum</label><input type="number" min="18" max="100" value={maxAge} onChange={e=>setMaxAge(e.target.value)} className="h-11 w-full rounded-xl border border-gray-200 px-3"/></div></div>
      <label className="mb-1 block text-sm font-semibold">Centres d’intérêt</label><input value={interests} onChange={e=>setInterests(e.target.value)} placeholder="Mode, humour, musique..." className="mb-4 h-12 w-full rounded-xl border border-gray-200 px-3"/>
      <div className="rounded-2xl bg-gradient-to-r from-violet-50 via-pink-50 to-sky-50 p-4"><p className="text-xs font-semibold text-gray-600">Portée estimée (indicative)</p><p className="mt-1 text-2xl font-extrabold">{Math.round(estimate*.7).toLocaleString("fr-FR")} – {Math.round(estimate*1.3).toLocaleString("fr-FR")} <span className="text-sm font-medium">vues</span></p><p className="mt-1 text-[10px] text-gray-500">Estimation indicative, non garantie. Aucune boutique ni lien de vente ne sera ajouté à la vidéo.</p></div>
      {error&&<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      <button onClick={()=>void submit()} disabled={busy||!videoId} className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 font-bold text-white disabled:opacity-50">{busy?"Préparation du paiement…":`Payer ${(Number(budget)||0).toLocaleString("fr-FR")} FCFA`}</button>
      {!videoId&&<p className="mt-2 text-center text-xs text-gray-500">Sélectionne « Promouvoir » depuis le menu d’une de tes vidéos.</p>}
    </section>
    <section className="mt-6"><h2 className="mb-3 text-lg font-extrabold">Mes promotions</h2>{campaigns.length===0?<p className="rounded-2xl bg-white p-4 text-sm text-gray-500">Aucune campagne pour le moment.</p>:campaigns.map(c=><article key={c.id} className="mb-3 rounded-2xl bg-white p-4 shadow-sm"><div className="flex items-center justify-between"><span className="font-bold">Vidéo · {c.video_id.slice(0,8)}</span><span className="rounded-full bg-purple-50 px-2 py-1 text-[10px] font-bold text-purple-700">{c.status}</span></div><p className="mt-1 text-xs text-gray-500">{c.budget_xof.toLocaleString("fr-FR")} FCFA · {c.duration_days} jour(s)</p><div className="mt-3 grid grid-cols-3 gap-2 text-center"><div><Eye size={16} className="mx-auto text-purple-500"/><b>{stats[c.id]?.views||0}</b><p className="text-[10px] text-gray-500">Vues</p></div><div><MousePointerClick size={16} className="mx-auto text-sky-500"/><b>{stats[c.id]?.clicks||0}</b><p className="text-[10px] text-gray-500">Clics</p></div><div><Heart size={16} className="mx-auto text-pink-500"/><b>{stats[c.id]?.likes||0}</b><p className="text-[10px] text-gray-500">J’aime</p></div></div>{c.status==="active"&&<button onClick={()=>void stop(c.id)} className="mt-3 flex items-center gap-2 text-xs font-bold text-red-600"><PauseCircle size={16}/> Arrêter la promotion</button>}</article>)}</section>
  </main>;
}
