"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Copy, Repeat2, Flag, EyeOff, Download, BookOpen, MessageCircle, Check, Megaphone, Link2, Send, Share2, Users, Grid2X2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { exportVideoWithMoshiWatermark } from "@/lib/video-watermark-export";

type Contact = { id: string; username: string | null; full_name: string | null; avatar_url: string | null };

function SocialLogo({ name }: { name: "Instagram" | "Facebook" | "YouTube" | "Snapchat" | "WhatsApp" }) {
  if (name === "Instagram") return <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="18" cy="6" r="1" fill="currentColor" stroke="none"/></svg>;
  if (name === "Facebook") return <svg viewBox="0 0 24 24" className="h-7 w-7"><path fill="currentColor" d="M13.5 21v-8h2.7l.4-3.1h-3.1V8c0-.9.3-1.5 1.6-1.5h1.7V3.7c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2H7.3V13h2.8v8z"/></svg>;
  if (name === "YouTube") return <svg viewBox="0 0 24 24" className="h-7 w-7"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6z"/></svg>;
  if (name === "Snapchat") return <svg viewBox="0 0 24 24" className="h-7 w-7"><path fill="currentColor" d="M12 2.2c-2.8 0-4.6 2.1-4.6 5.2 0 .8.1 1.7.2 2.5-.4.2-.9.1-1.5-.2-.4-.2-.8-.1-1 .3-.2.4 0 .8.4 1 .8.5 1.6.6 2.2.5-.8 1.7-2.1 2.8-4 3.5-.5.2-.7.6-.5 1 .2.4.7.5 1.1.6.7.1 1.2.3 1.4.8.2.4.2.8 1 .9.7.1 1.4-.1 2.1.4.8.6 1.7 1.1 3.2 1.1s2.4-.5 3.2-1.1c.7-.5 1.4-.3 2.1-.4.8-.1.8-.5 1-.9.2-.5.7-.7 1.4-.8.4-.1.9-.2 1.1-.6.2-.4 0-.8-.5-1-1.9-.7-3.2-1.8-4-3.5.6.1 1.4 0 2.2-.5.4-.2.6-.6.4-1-.2-.4-.6-.5-1-.3-.6.3-1.1.4-1.5.2.1-.8.2-1.7.2-2.5 0-3.1-1.8-5.2-4.6-5.2Z"/></svg>;
  return <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20.5 11.7a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.4-4.9a8.4 8.4 0 1 1 16.1-3.9Z"/><path d="M8.3 7.8c.3-.5.6-.5.9-.5h.5c.2 0 .4.1.5.4l.8 1.9c.1.2.1.4-.1.6l-.6.7c-.2.2-.2.4 0 .7.5.8 1.2 1.5 2 2 .3.2.5.2.7 0l.8-.9c.2-.2.4-.2.7-.1l1.8.9c.3.1.4.3.4.5 0 .3-.2 1.2-.8 1.6-.5.4-1.2.6-2 .4-1-.2-2.3-.8-3.8-2.1-1.2-1.1-2-2.4-2.2-3.4-.2-.8 0-1.4.4-1.9Z"/></svg>;
}

export default function SendToSheet({ videoId, videoUrl, creatorUsername, allowDownload, isOwner, onClose, onShared, onHide }: {
  videoId: string; videoUrl: string; creatorUsername: string; allowDownload: boolean; isOwner: boolean;
  onClose: () => void; onShared: () => void; onHide: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [readyToSaveFile, setReadyToSaveFile] = useState<File | null>(null);
  const [canSaveToPhotos, setCanSaveToPhotos] = useState(false);
  const headerTouchStartY = useRef<number | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/videos/${videoId}` : `/videos/${videoId}`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setContactsLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (active) setContactsLoading(false); return; }
      if (active) setUserId(user.id);

      // Priorité aux interlocuteurs des conversations récentes.
      const { data: recentMessages } = await supabase.from("messages")
        .select("sender_id,receiver_id,created_at")
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .order("created_at", { ascending: false }).limit(100);
      const recentIds: string[] = [];
      for (const message of recentMessages || []) {
        const peer = message.sender_id === user.id ? message.receiver_id : message.sender_id;
        if (peer && peer !== user.id && !recentIds.includes(peer)) recentIds.push(peer);
      }

      // Complète avec les abonnements et les abonnés les plus récents.
      const [followingResult, followersResult] = await Promise.all([
        supabase.from("follows").select("following_id,created_at").eq("follower_id", user.id).order("created_at", {ascending:false}).limit(100),
        supabase.from("follows").select("follower_id,created_at").eq("following_id", user.id).order("created_at", {ascending:false}).limit(100),
      ]);
      const networkIds = [
        ...(followingResult.data || []).map(row => row.following_id),
        ...(followersResult.data || []).map(row => row.follower_id),
      ].filter((id): id is string => !!id && id !== user.id);
      const ids = [...recentIds, ...networkIds.filter(id => !recentIds.includes(id))];
      if (!ids.length) { if (active) { setContacts([]); setContactsLoading(false); } return; }
      const { data: profiles, error: profileError } = await supabase.from("profiles")
        .select("id,username,full_name,avatar_url").in("id", ids);
      if (profileError) console.error("Chargement des profils :", profileError);
      const byId = new Map(((profiles || []) as Contact[]).map(profile => [profile.id, profile]));
      const ordered = ids.map(id => byId.get(id)).filter((item): item is Contact => !!item);
      if (active) { setContacts(ordered); setContactsLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    const preventBackgroundTouch = (event: TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[data-send-sheet-scroll="true"]')) return;
      if (target?.closest?.('[data-send-sheet-header="true"]')) return;
      event.preventDefault();
    };
    document.addEventListener("touchmove", preventBackgroundTouch, { passive: false });
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
      document.removeEventListener("touchmove", preventBackgroundTouch);
    };
  }, []);

  const recordShare = async (_channel: string) => {
    const { error: countError } = await supabase.rpc("increment_video_share", { p_video_id: videoId });
    if (countError) throw countError;
    onShared();
  };

  const sendTo = async (contact: Contact) => {
    if (sent.includes(contact.id) || !userId) return;
    setBusy(contact.id); setError("");
    try {
      const { data: conversationId, error: conversationError } = await supabase.rpc("create_conversation", { participant_ids: [userId, contact.id] });
      if (conversationError) throw conversationError;
      if (!conversationId) throw new Error("La conversation n’a pas pu être créée.");
      const { error: messageError } = await supabase.from("messages").insert({
        conversation_id: conversationId, sender_id: userId, receiver_id: contact.id,
        content: "Je te partage cette vidéo Moshi",
        attachment_url: shareUrl, video_id: videoId, message_type: "video", read: false
      });
      if (messageError) throw messageError;
      await recordShare("direct_message");
      setSent(previous => [...previous, contact.id]);
    } catch (e) {
      console.error("Envoi vidéo en message privé :", e);
      setError("Envoi impossible. Vérifie les paramètres de confidentialité de ce contact.");
    } finally { setBusy(""); }
  };

  const act = async (key: string, action: () => Promise<void>) => {
    setBusy(key); setError("");
    try { await action(); } catch (e) { console.error("Partage vidéo :", e); setError(e instanceof Error ? e.message : "Cette action n'a pas pu aboutir. Réessaie."); }
    finally { setBusy(""); }
  };

  const copyLink = () => act("copy", async () => { await navigator.clipboard.writeText(shareUrl); await recordShare("copy_link"); setCopied(true); window.setTimeout(()=>setCopied(false),2200); });
  const external = (channel: string, url: string) => act(channel, async () => { const opened = window.open(url, "_blank", "noopener,noreferrer"); if (!opened && !url.startsWith("sms:")) throw new Error("Partage externe bloqué par le navigateur."); await recordShare(channel); });

  const saveExportedVideoToPhotos = () => {
    if (!readyToSaveFile) return;
    const shareApi = navigator as Navigator & {
      share?: (data: ShareData) => Promise<void>;
    };
    if (!shareApi.share) return;
    void shareApi.share({ title: "Vidéo Moshi", files: [readyToSaveFile] })
      .then(() => {
        setReadyToSaveFile(null);
        setCanSaveToPhotos(false);
      })
      .catch((shareError: unknown) => {
        if (shareError instanceof DOMException && shareError.name === "AbortError") return;
        setError("Le partage vers Photos n’a pas abouti. Le fichier reste disponible dans Téléchargements.");
      });
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <button aria-label="Fermer Envoyer à" onClick={onClose} className="fixed inset-0 z-[299] bg-[#1E1B4B]/25 backdrop-blur-[3px]" />
      <section role="dialog" aria-modal="true" aria-label="Envoyer à" className="fixed inset-x-0 bottom-0 z-[300] flex max-h-[calc(100dvh-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-t-[24px] border border-[#E9E4F2] bg-white pt-2 pb-[calc(env(safe-area-inset-bottom)+16px)] text-[#1E1B4B] shadow-[0_-12px_40px_rgba(30,27,75,0.16)]">
        <header data-send-sheet-header="true" className="shrink-0 px-4" onTouchStart={e=>{headerTouchStartY.current=e.touches[0]?.clientY??null;}} onTouchEnd={e=>{const start=headerTouchStartY.current;const end=e.changedTouches[0]?.clientY;headerTouchStartY.current=null;if(start!==null&&end!==undefined&&end-start>65)onClose();}}>
          <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[#D8D2E4]" />
          <div className="relative flex h-9 items-center justify-center">
            <h2 className="text-lg font-extrabold">Envoyer à</h2>
            <button onClick={onClose} aria-label="Fermer" className="absolute right-0 flex h-9 w-9 items-center justify-center rounded-full text-[#1E1B4B]"><X size={20}/></button>
          </div>
        </header>
        <div className="mt-2 shrink-0 border-b border-[#E9E4F2] py-1.5">
          {contactsLoading ? <p className="px-4 py-4 text-xs text-[#7657D6]">Chargement des contacts…</p> : contacts.length === 0 ? <p className="px-4 py-4 text-xs text-[#514B78]">Aucun contact pour le moment</p> : (
            <div data-send-sheet-scroll="true" className="flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [touch-action:pan-x] scroll-smooth [scroll-snap-type:x_proximity] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
              {contacts.map(contact => <button key={contact.id} type="button" disabled={!!busy || sent.includes(contact.id)} onClick={() => void sendTo(contact)} className="flex w-[64px] shrink-0 snap-start flex-col items-center gap-1 text-center disabled:opacity-70">
                <span className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#F45AA5] via-[#8B5CF6] to-[#4FA3F7] p-[1.5px]">
                  <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#F1EDF9] text-base font-bold text-[#1E1B4B]">{contact.avatar_url ? <img src={contact.avatar_url} alt="" className="h-full w-full object-cover"/> : (contact.username || contact.full_name || "?").slice(0,1).toUpperCase()}</span>
                  {sent.includes(contact.id) && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/90 text-[#1E1B4B]"><Check size={23}/></span>}
                </span>
                <span className="line-clamp-2 w-full whitespace-normal text-[11px] leading-tight text-[#1E1B4B]">{contact.username ? "@"+contact.username : contact.full_name}</span>
                <span className="text-[10px] font-semibold text-[#7657D6]">{sent.includes(contact.id) ? "Envoyé ✓" : busy === contact.id ? "Envoi…" : ""}</span>
              </button>)}
            </div>
          )}
        </div>
        <div className="min-h-0 shrink-0 border-t border-[#E9E4F2] pt-1.5">
          <div data-send-sheet-scroll="true" className="flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [touch-action:pan-x] [scroll-snap-type:x_proximity] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
            {[
              {label:"Republier",icon:Repeat2,bg:"moshi-gradient text-white",fn:()=>act("repost",async()=>{if(!userId)throw new Error("auth");const {data:source,error:sourceError}=await supabase.from("videos").select("user_id,allow_share,status,is_public,product_id").eq("id",videoId).maybeSingle();if(sourceError)throw sourceError;if(!source||source.status!=="published"||source.is_public!==true||source.product_id)throw new Error("Cette vidéo n’est plus disponible au partage.");if(source.user_id!==userId&&source.allow_share!==true)throw new Error("Le créateur n’autorise pas la republication de cette vidéo.");const {data,error}=await supabase.from("video_reposts").upsert({video_id:videoId,user_id:userId,comment:null},{onConflict:"video_id,user_id",ignoreDuplicates:true}).select("id").maybeSingle();if(error)throw error;if(data)await recordShare("repost");else setError("Tu as déjà republié cette vidéo.");})},
              {label:"Duo",icon:Users,bg:"moshi-gradient text-white",fn:()=>{window.location.href="/create/record?mode=duo&videoId="+encodeURIComponent(videoId);}},
              {label:"Collage",icon:Grid2X2,bg:"moshi-gradient text-white",fn:()=>{window.location.href="/create/record?mode=collage&videoId="+encodeURIComponent(videoId);}},
              {label:"Copier le lien",icon:Link2,bg:"moshi-gradient text-white",fn:copyLink},
              {label:"WhatsApp",icon:Send,bg:"bg-[#25D366] text-white",fn:()=>external("whatsapp",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Statut WhatsApp",icon:Send,bg:"bg-[#25D366] text-white",fn:()=>external("whatsapp_status",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Instagram Direct",icon:MessageCircle,bg:"bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 text-white",fn:()=>external("instagram","https://www.instagram.com/direct/inbox/")},
              {label:"Snapchat",icon:Share2,bg:"bg-[#FFFC00] text-black",fn:()=>external("snapchat","https://www.snapchat.com/")},
              {label:"SMS",icon:MessageCircle,bg:"bg-[#64748B] text-white",fn:()=>external("sms",`sms:?&body=${encodeURIComponent(shareUrl)}`)},
              {label:"E-mail",icon:Send,bg:"bg-[#64748B] text-white",fn:()=>external("email",`mailto:?subject=${encodeURIComponent("Vidéo Moshi")}&body=${encodeURIComponent(shareUrl)}`)},
              {label:"Plus",icon:Share2,bg:"bg-[#E9E4F2] text-[#1E1B4B]",fn:()=>{if(navigator.share)void navigator.share({title:"Vidéo Moshi",url:shareUrl}).then(()=>recordShare("native")).catch(()=>{});else void copyLink();}},
            ].map(item=><button key={item.label} type="button" onClick={item.fn} disabled={!!busy} className="flex w-[72px] shrink-0 snap-start flex-col items-center gap-1 text-center disabled:opacity-40">
              <span className={`flex h-12 w-12 items-center justify-center rounded-full shadow-sm ${item.bg}`}>{item.label === "Instagram Direct" ? <SocialLogo name="Instagram"/> : item.label.includes("WhatsApp") ? <SocialLogo name="WhatsApp"/> : item.label === "Snapchat" ? <SocialLogo name="Snapchat"/> : <item.icon size={25} strokeWidth={2.5}/>}</span>
              <span className="w-full line-clamp-2 whitespace-normal text-[11px] font-semibold leading-tight text-[#1E1B4B]">{item.label}</span>
            </button>)}
          </div>
          <div className="mt-1 border-t border-[#E9E4F2] pt-1.5">
            <div data-send-sheet-scroll="true" className="flex gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1 [touch-action:pan-x] [scroll-snap-type:x_proximity] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
              {[
                {label:"Signaler",icon:Flag,fn:()=>act("report",async()=>{if(!userId)throw new Error("auth");const reason=window.prompt("Motif : spam, harcèlement, nudité, violence, désinformation, droits d’auteur ou autre","other")||"";if(!reason)return;const normalized=reason.toLowerCase().includes("spam")?"spam":reason.toLowerCase().includes("harc")?"harassment":reason.toLowerCase().includes("nud")?"nudity":reason.toLowerCase().includes("viol")?"violence":reason.toLowerCase().includes("dés")?"misinformation":reason.toLowerCase().includes("droit")?"copyright":"other";const {error}=await supabase.from("video_reports").insert({video_id:videoId,reporter_id:userId,reason:normalized});if(error)throw error;})},
              {label:"Pas intéressé(e)",icon:EyeOff,fn:()=>act("hide",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_hidden").upsert({video_id:videoId,user_id:userId,reason:"not_interested"});if(error)throw error;onHide();onClose();})},
              {label:"Télécharger",icon:Download,fn:()=>act("download",async()=>{if(!allowDownload)throw new Error("Le créateur n’autorise pas le téléchargement de cette vidéo.");setReadyToSaveFile(null);setCanSaveToPhotos(false);const file=await exportVideoWithMoshiWatermark("/api/videos/"+videoId+"?download=1&watermark=1",creatorUsername);const shareApi=navigator as Navigator & {canShare?:(data?:ShareData)=>boolean};const supportsFileShare=!!shareApi.canShare?.({files:[file]});setReadyToSaveFile(supportsFileShare?file:null);setCanSaveToPhotos(supportsFileShare);try{await recordShare("download");}catch(analyticsError){console.warn("Statistique de téléchargement non enregistrée :",analyticsError);}}),disabled:!allowDownload},
              {label:"Ajouter à la Story",icon:BookOpen,fn:()=>act("story",async()=>{if(!userId)throw new Error("auth");const {data:source,error:sourceError}=await supabase.from("videos").select("id,user_id,status,is_public,allow_share,product_id").eq("id",videoId).maybeSingle();if(sourceError)throw sourceError;if(!source||source.status!=="published"||source.is_public!==true||source.product_id)throw new Error("Cette vidéo n’est plus disponible au partage.");if(source.user_id!==userId&&source.allow_share!==true)throw new Error("Le créateur n’autorise pas le partage de cette vidéo.");const {error}=await supabase.from("stories").insert({user_id:userId,media_url:videoUrl,media_type:"video",caption:"Vidéo partagée sur Moshi",source_video_id:videoId,expires_at:new Date(Date.now()+86400000).toISOString()});if(error)throw error;await recordShare("story");})},
              ...(isOwner?[{label:"Promouvoir",icon:Megaphone,fn:()=>{window.location.href="/promote?video="+videoId;}}]:[]),
              {label:"Lien de la publication",icon:Link2,fn:copyLink},
              ].map(item=><button key={item.label} type="button" onClick={item.fn} disabled={!!busy||("disabled" in item&&!!item.disabled)} className="flex w-[72px] shrink-0 snap-start flex-col items-center gap-1 text-center disabled:opacity-35">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F0ECF8] text-[#1E1B4B]"><item.icon size={25} strokeWidth={2.3}/></span>
                <span className="line-clamp-2 w-full text-[11px] font-semibold leading-tight text-[#1E1B4B]">{busy === "download" && item.label === "Télécharger" ? "Préparation…" : item.label}</span>
              </button>)}
            </div>
          </div>
          {busy === "download" && <p role="status" aria-live="polite" className="mt-2 text-center text-[11px] font-semibold text-[#7657D6]">Préparation de ta vidéo filigranée… Garde cette fenêtre ouverte jusqu’à la fin.</p>}
          {canSaveToPhotos && readyToSaveFile && <div className="mx-4 mt-2 rounded-xl border border-[#DCD3F2] bg-[#F7F3FF] p-3">
            <p className="mb-2 text-center text-[11px] leading-relaxed text-[#514B78]">Ta vidéo Moshi est prête. Ouvre la feuille de partage iOS puis choisis « Enregistrer la vidéo » pour l’ajouter à Photos.</p>
            <button type="button" onClick={saveExportedVideoToPhotos} className="w-full rounded-full moshi-gradient px-4 py-2.5 text-sm font-bold text-white">Enregistrer dans Photos</button>
          </div>}
          {!allowDownload && <p className="mt-1 text-[10px] text-[#8A83A6]">Le créateur n’autorise pas le téléchargement.</p>}
        </div>
        {copied && <p role="status" className="mt-2 text-center text-xs font-bold text-[#7657D6]">Lien copié</p>}{error && <p role="alert" className="mt-3 rounded-xl border border-[#F3D7E2] bg-[#FFF2F6] px-3 py-2 text-xs text-[#9F315B]">{error}</p>}
      </section>
    </>, document.body
  );
}
