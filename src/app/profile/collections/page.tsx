"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {ArrowLeft,FolderPlus,Bookmark,Check} from "lucide-react";
import {createClient} from "@/lib/supabase/client";
type Collection={id:string;name:string};
type SavedVideo={id:string;caption:string|null;view_count:number};
export default function SavedCollectionsPage(){
 const supabase=useMemo(()=>createClient(),[]);
 const [collections,setCollections]=useState<Collection[]>([]);
 const [videos,setVideos]=useState<SavedVideo[]>([]);
 const [selected,setSelected]=useState("");
 const [name,setName]=useState("");
 const [members,setMembers]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const load=async()=>{
  const {data:{user}}=await supabase.auth.getUser();if(!user){setError("Connecte-toi pour gérer tes collections.");return;}
  const [collectionResult,savesResult]=await Promise.all([
   supabase.from("video_collections").select("id,name").eq("user_id",user.id).order("created_at",{ascending:false}),
   supabase.from("video_saves").select("video_id").eq("user_id",user.id).order("created_at",{ascending:false})
  ]);
  if(collectionResult.error||savesResult.error){console.error("Collections enregistrées:",collectionResult.error||savesResult.error);setError("Impossible de charger tes vidéos enregistrées.");return;}
  setCollections(collectionResult.data||[]);
  const ids=(savesResult.data||[]).map(x=>x.video_id);
  if(ids.length){const {data,error:videosError}=await supabase.from("videos").select("id,caption,view_count").in("id",ids).eq("status","published").is("product_id",null);if(videosError){console.error(videosError);return;}setVideos((data||[]) as SavedVideo[]);}
  else setVideos([]);
 };
 useEffect(()=>{void load();},[]);
 const create=async()=>{
  if(!name.trim())return;setBusy(true);setError("");
  const {data:{user}}=await supabase.auth.getUser();if(!user){setError("Connecte-toi.");setBusy(false);return;}
  const {data,error:createError}=await supabase.from("video_collections").insert({user_id:user.id,name:name.trim()}).select("id,name").single();
  if(createError){console.error("Création collection:",createError);setError("Impossible de créer ce dossier.");}else{setCollections(old=>[data,...old]);setSelected(data.id);setName("");}
  setBusy(false);
 };
 const toggle=async(videoId:string)=>{
  if(!selected)return;const exists=members.includes(videoId);
  const result=exists?await supabase.from("video_collection_items").delete().eq("collection_id",selected).eq("video_id",videoId):await supabase.from("video_collection_items").insert({collection_id:selected,video_id:videoId});
  if(result.error){console.error("Modification collection:",result.error);setError("Impossible de modifier ce dossier.");return;}
  setMembers(old=>exists?old.filter(id=>id!==videoId):[...old,videoId]);
 };
 useEffect(()=>{if(!selected){setMembers([]);return;}let active=true;void supabase.from("video_collection_items").select("video_id").eq("collection_id",selected).then(({data,error})=>{if(error){console.error(error);return;}if(active)setMembers((data||[]).map(x=>x.video_id));});return()=>{active=false;};},[selected,supabase]);
 return <main className="min-h-[100dvh] bg-[#f7f5fb] px-4 pb-24 pt-[calc(env(safe-area-inset-top)+16px)] text-gray-900"><header className="mb-5 flex items-center gap-3"><Link href="/profile/me" className="flex h-10 w-10 items-center justify-center rounded-full bg-white"><ArrowLeft size={19}/></Link><div><p className="text-xs font-bold text-purple-600">MOSHI</p><h1 className="text-xl font-extrabold">Enregistrés</h1></div></header><section className="rounded-2xl bg-white p-4 shadow-sm"><h2 className="mb-3 flex items-center gap-2 font-bold"><FolderPlus size={18} className="text-purple-600"/> Créer un dossier</h2><div className="flex gap-2"><input value={name} onChange={e=>setName(e.target.value)} maxLength={60} placeholder="Nom du dossier" className="h-11 min-w-0 flex-1 rounded-xl border px-3 text-sm"/><button onClick={()=>void create()} disabled={busy||!name.trim()} className="rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 text-sm font-bold text-white disabled:opacity-50">Créer</button></div></section><section className="mt-5"><h2 className="mb-3 font-extrabold">Mes dossiers</h2><div className="flex gap-2 overflow-x-auto pb-2"><button onClick={()=>setSelected("")} className={!selected?"rounded-full bg-gray-900 px-4 py-2 text-xs font-bold text-white":"rounded-full bg-white px-4 py-2 text-xs font-semibold"}>Toutes les vidéos</button>{collections.map(item=><button key={item.id} onClick={()=>setSelected(item.id)} className={selected===item.id?"rounded-full bg-gray-900 px-4 py-2 text-xs font-bold text-white":"rounded-full bg-white px-4 py-2 text-xs font-semibold"}>{item.name}</button>)}</div></section><section className="mt-4"><h2 className="mb-3 font-extrabold">Vidéos enregistrées</h2>{error&&<p className="mb-3 rounded-xl bg-red-50 p-3 text-xs text-red-600">{error}</p>}{videos.length===0?<p className="rounded-2xl bg-white p-5 text-sm text-gray-500">Aucune vidéo dans ce dossier.</p>:videos.map(video=><article key={video.id} className="mb-2 flex items-center gap-3 rounded-xl bg-white p-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600"><Bookmark size={18}/></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{video.caption||"Vidéo Moshi"}</p><p className="text-[10px] text-gray-400">{video.view_count.toLocaleString("fr-FR")} vues</p></div>{selected&&<button onClick={()=>void toggle(video.id)} aria-label={members.includes(video.id)?"Retirer du dossier":"Ajouter au dossier"} className="rounded-full bg-purple-50 px-3 py-2 text-[10px] font-bold text-purple-600">{members.includes(video.id)?<Check size={17}/>: "Ajouter"}</button>}{!selected&&collections.length>0&&<select aria-label="Ajouter à un dossier" defaultValue="" onChange={e=>{setSelected(e.target.value);}} className="max-w-28 rounded-lg border p-2 text-[10px]"><option value="" disabled>Dossier…</option>{collections.map(col=><option key={col.id} value={col.id}>{col.name}</option>)}</select>}</article>)}</section></main>;
}
