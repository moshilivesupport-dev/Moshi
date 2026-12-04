"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Search, Copy, Repeat2, Flag, EyeOff, Download, BookOpen, MessageCircle, Check, Megaphone, Link2, Send, Share2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { downloadWithWatermark } from "@/components/video/VideoActionsMenu";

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
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const dragStartY = useMemo(() => ({ current: 0 }), []);
  const [userId, setUserId] = useState<string | null>(null);
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/video/${videoId}` : `/videos/${videoId}`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      if (active) setUserId(user.id);
      const { data: follows, error: followError } = await supabase.from("follows").select("following_id").eq("follower_id", user.id).limit(80);
      if (followError) { console.error("Chargement des contacts :", followError); if (active) setError("Impossible de charger les contacts."); return; }
      const ids = (follows || []).map(x => x.following_id).filter((id: string) => id !== user.id);
      if (!ids.length) return;
      const { data, error: profileError } = await supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", ids);
      if (profileError) { console.error("Chargement des profils :", profileError); return; }
      if (active) setContacts((data || []) as Contact[]);
    };
    void load();
    return () => { active = false; };
  }, [supabase]);

  const recordShare = async (_channel: string) => {
    const { error: countError } = await supabase.rpc("increment_video_share", { p_video_id: videoId });
    if (countError) throw countError;
    onShared();
  };

  const sendTo = async (contact: Contact) => {
    const followUpNote = sent.includes(contact.id) ? window.prompt("Ajouter un message à cette vidéo ?", "") : null;
    if (sent.includes(contact.id) && followUpNote === null) return;
    if (!userId) { setError("Connecte-toi pour envoyer cette vidéo."); return; }
    setBusy(contact.id); setError("");
    try {
      const { data: conversationId, error: conversationError } = await supabase.rpc("create_conversation", { participant_ids: [userId, contact.id] });
      if (conversationError) throw conversationError;
      if (!conversationId) throw new Error("La conversation n’a pas pu être créée.");

      const { error: messageError } = await supabase.from("messages").insert({
        conversation_id: conversationId, sender_id: userId, receiver_id: contact.id,
        content: (followUpNote ?? note).trim() || "Je te partage cette vidéo Moshi",
        attachment_url: shareUrl, message_type: "video", read: false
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
    try { await action(); } catch (e) { console.error("Partage vidéo :", e); setError("Cette action n'a pas pu aboutir. Réessaie."); }
    finally { setBusy(""); }
  };

  const filtered = contacts.filter(c => (c.username || c.full_name || "").toLowerCase().includes(query.toLowerCase()));
  const copyLink = () => act("copy", async () => { await navigator.clipboard.writeText(shareUrl); await recordShare("copy_link"); setCopied(true); window.setTimeout(()=>setCopied(false),2200); });
  const external = (channel: string, url: string) => act(channel, async () => { const opened = window.open(url, "_blank", "noopener,noreferrer"); if (!opened && !url.startsWith("sms:")) throw new Error("Partage externe bloqué par le navigateur."); await recordShare(channel); });

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <button aria-label="Fermer Envoyer à" onClick={onClose} className="fixed inset-0 z-[100] bg-[#1E1B4B]/25 backdrop-blur-[3px]" />
      <section role="dialog" aria-modal="true" aria-label="Envoyer à" className="fixed inset-x-0 bottom-0 z-[101] max-h-[47dvh] overflow-y-auto overscroll-y-contain rounded-t-[24px] border border-[#E9E4F2] bg-white px-3 pb-[calc(8px+env(safe-area-inset-bottom))] pt-2 text-[#1E1B4B] shadow-[0_-12px_40px_rgba(30,27,75,0.16)]" onTouchStart={e=>{dragStartY.current=e.touches[0]?.clientY||0;}} onTouchEnd={e=>{const end=e.changedTouches[0]?.clientY||0;if(end-dragStartY.current>90)onClose();}}>
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#D8D2E4]" />
        <header className="flex items-center justify-between">
          <Search size={25} className="text-[#1E1B4B]" />
          <h2 className="text-lg font-extrabold">Envoyer à</h2>
          <button onClick={onClose} aria-label="Fermer" className="flex h-9 w-9 items-center justify-center rounded-full text-[#1E1B4B]"><X size={20}/></button>
        </header>
        <div className="mt-2 flex items-center gap-2 rounded-full border border-[#E9E4F2] bg-[#F7F5FB] px-3">
          <Search size={16} className="text-[#514B78]"/>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un contact" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-[#1E1B4B] outline-none placeholder:text-[#8A83A6]"/>
        </div>
        <input value={note} onChange={e => setNote(e.target.value.slice(0,180))} placeholder="Ajouter un message..." className="mt-1.5 h-8 w-full rounded-xl border border-[#E9E4F2] bg-[#F7F5FB] px-3 text-xs text-[#1E1B4B] outline-none placeholder:text-[#8A83A6]"/>
        <div className="mt-2 flex gap-3 overflow-x-auto overscroll-x-contain pb-2 [touch-action:pan-x] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
          {filtered.map(contact => <button key={contact.id} disabled={!!busy} onClick={() => void sendTo(contact)} className="flex w-[64px] shrink-0 flex-col items-center gap-1 text-center disabled:opacity-60">
            <span className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#F45AA5] via-[#8B5CF6] to-[#4FA3F7] p-[1.5px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#F1EDF9] text-base font-bold text-[#1E1B4B]">{contact.avatar_url ? <img src={contact.avatar_url} alt="" className="h-full w-full object-cover"/> : (contact.username || contact.full_name || "?").slice(0,1).toUpperCase()}</span>
              {sent.includes(contact.id) && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/90 text-[#1E1B4B]"><Check size={23}/></span>}
            </span>
            <span className="line-clamp-2 w-full whitespace-normal text-[11px] leading-tight text-[#1E1B4B]">{contact.username ? "@"+contact.username : contact.full_name}</span>
            <span className="text-[10px] text-[#7657D6]">{sent.includes(contact.id) ? "Envoyé ✓ · Message" : busy === contact.id ? "Envoi…" : ""}</span>
          </button>)}
          {!filtered.length && <p className="py-4 text-xs text-gray-500">{contacts.length ? "Aucun contact trouvé." : "Suis des comptes pour partager avec eux ici."}</p>}
        </div>
        <div className="border-t border-[#E9E4F2] pt-2">
          <div className="flex gap-3 overflow-x-auto overscroll-x-contain pb-2 [touch-action:pan-x] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
            {[
              {label:"Republier",icon:Repeat2,bg:"moshi-gradient text-white",fn:()=>act("repost",async()=>{if(!userId)throw new Error("auth");const {data,error}=await supabase.from("video_reposts").upsert({video_id:videoId,user_id:userId,comment:note.trim()||null},{onConflict:"video_id,user_id",ignoreDuplicates:true}).select("id").maybeSingle();if(error)throw error;if(data)await recordShare("repost");else setError("Tu as déjà republié cette vidéo.");})},
              {label:"Copier le lien",icon:Link2,bg:"moshi-gradient text-white",fn:copyLink},
              {label:"WhatsApp",icon:Send,bg:"bg-[#25D366] text-white",fn:()=>external("whatsapp",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Statut WhatsApp",icon:Send,bg:"bg-[#25D366] text-white",fn:()=>external("whatsapp_status",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Instagram Direct",icon:MessageCircle,bg:"bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 text-white",fn:()=>external("instagram","https://www.instagram.com/direct/inbox/")},
              {label:"Snapchat",icon:Share2,bg:"bg-[#FFFC00] text-black",fn:()=>external("snapchat","https://www.snapchat.com/")},
              {label:"SMS",icon:MessageCircle,bg:"bg-[#64748B] text-white",fn:()=>external("sms",`sms:?&body=${encodeURIComponent(shareUrl)}`)},
              {label:"E-mail",icon:Send,bg:"bg-[#64748B] text-white",fn:()=>external("email",`mailto:?subject=${encodeURIComponent("Vidéo Moshi")}&body=${encodeURIComponent(shareUrl)}`)},
              {label:"Plus",icon:Share2,bg:"bg-[#E9E4F2] text-[#1E1B4B]",fn:()=>{if(navigator.share)void navigator.share({title:"Vidéo Moshi",url:shareUrl}).then(()=>recordShare("native")).catch(()=>{});else void copyLink();}},
            ].map(item=><button key={item.label} type="button" onClick={item.fn} disabled={!!busy} className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 text-center disabled:opacity-40">
              <span className={`flex h-12 w-12 items-center justify-center rounded-full shadow-sm ${item.bg}`}>{item.label === "Instagram Direct" ? <SocialLogo name="Instagram"/> : item.label.includes("WhatsApp") ? <SocialLogo name="WhatsApp"/> : item.label === "Snapchat" ? <SocialLogo name="Snapchat"/> : <item.icon size={25} strokeWidth={2.5}/>}</span>
              <span className="w-full text-[11px] font-semibold leading-tight text-[#1E1B4B]">{item.label}</span>
            </button>)}
          </div>
          <div className="border-t border-[#E9E4F2] pt-2">
            <div className="flex gap-3 overflow-x-auto overscroll-x-contain pb-2 [touch-action:pan-x] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onPointerDown={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()} onWheel={e=>e.stopPropagation()}>
              {[
                {label:"Signaler",icon:Flag,fn:()=>act("report",async()=>{if(!userId)throw new Error("auth");const reason=window.prompt("Motif : spam, harcèlement, nudité, violence, désinformation, droits d’auteur ou autre","other")||"";if(!reason)return;const normalized=reason.toLowerCase().includes("spam")?"spam":reason.toLowerCase().includes("harc")?"harassment":reason.toLowerCase().includes("nud")?"nudity":reason.toLowerCase().includes("viol")?"violence":reason.toLowerCase().includes("dés")?"misinformation":reason.toLowerCase().includes("droit")?"copyright":"other";const {error}=await supabase.from("video_reports").insert({video_id:videoId,reporter_id:userId,reason:normalized});if(error)throw error;})},
              {label:"Pas intéressé(e)",icon:EyeOff,fn:()=>act("hide",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_hidden").upsert({video_id:videoId,user_id:userId,reason:"not_interested"});if(error)throw error;onHide();onClose();})},
              {label:"Télécharger",icon:Download,fn:()=>act("download",async()=>{if(!allowDownload)throw new Error("download disabled");await downloadWithWatermark("/api/videos/"+videoId+"?download=1",creatorUsername);await recordShare("download");}),disabled:!allowDownload},
              {label:"Ajouter à la Story",icon:BookOpen,fn:()=>act("story",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("stories").insert({user_id:userId,media_url:videoUrl,media_type:"video",caption:"Vidéo partagée sur Moshi",expires_at:new Date(Date.now()+86400000).toISOString()});if(error)throw error;await recordShare("story");})},
              ...(isOwner?[{label:"Promouvoir",icon:Megaphone,fn:()=>{window.location.href="/promote?video="+videoId;}}]:[]),
              {label:"Lien de la publication",icon:Link2,fn:copyLink},
              ].map(item=><button key={item.label} type="button" onClick={item.fn} disabled={!!busy||("disabled" in item&&!!item.disabled)} className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 text-center disabled:opacity-35">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F0ECF8] text-[#1E1B4B]"><item.icon size={25} strokeWidth={2.3}/></span>
                <span className="line-clamp-2 w-full text-[11px] font-semibold leading-tight text-[#1E1B4B]">{item.label}</span>
              </button>)}
            </div>
          </div>
          {!allowDownload && <p className="mt-1 text-[10px] text-[#8A83A6]">Le créateur n’autorise pas le téléchargement.</p>}
        </div>
        {copied && <p role="status" className="mt-2 text-center text-xs font-bold text-[#7657D6]">Lien copié</p>}{error && <p role="alert" className="mt-3 rounded-xl border border-[#F3D7E2] bg-[#FFF2F6] px-3 py-2 text-xs text-[#9F315B]">{error}</p>}
      </section>
    </>, document.body
  );
}
