"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Search, Copy, Repeat2, Flag, EyeOff, Download, BookOpen, MessageCircle, Share2, Check, Users, Megaphone } from "lucide-react";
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
    if (!userId) { setError("Connecte-toi pour envoyer cette vidéo."); return; }
    setBusy(contact.id); setError("");
    try {
      const { data: conversationId, error: conversationError } = await supabase.rpc("create_conversation", { participant_ids: [userId, contact.id] });
      if (conversationError) throw conversationError;
      if (!conversationId) throw new Error("La conversation n’a pas pu être créée.");

      const { error: messageError } = await supabase.from("messages").insert({
        conversation_id: conversationId, sender_id: userId, receiver_id: contact.id,
        content: note.trim() || "Je te partage cette vidéo Moshi",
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
  const copyLink = () => act("copy", async () => { await navigator.clipboard.writeText(shareUrl); await recordShare("copy_link"); });
  const external = (channel: string, url: string) => act(channel, async () => { const opened = window.open(url, "_blank", "noopener,noreferrer"); if (!opened && !url.startsWith("sms:")) throw new Error("Partage externe bloqué par le navigateur."); await recordShare(channel); });

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <button aria-label="Fermer Envoyer à" onClick={onClose} className="fixed inset-0 z-[100] bg-[#1E1B4B]/25 backdrop-blur-[3px]" />
      <section role="dialog" aria-modal="true" aria-label="Envoyer à" className="fixed inset-x-0 bottom-0 z-[101] max-h-[68dvh] overflow-y-auto rounded-t-[24px] border border-white/70 bg-[rgba(237,230,247,0.94)] px-3 pb-[calc(12px+env(safe-area-inset-bottom))] pt-2 text-[#1E1B4B] shadow-[0_-12px_40px_rgba(30,27,75,0.20)] backdrop-blur-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200" />
        <header className="flex items-center justify-between">
          <Search size={21} className="text-gray-600" />
          <h2 className="text-base font-extrabold">Envoyer à</h2>
          <button onClick={onClose} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/65 text-[#1E1B4B]"><X size={20}/></button>
        </header>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/70 bg-white/60 px-3">
          <Search size={16} className="text-gray-500"/>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un contact" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400"/>
        </div>
        <input value={note} onChange={e => setNote(e.target.value.slice(0,180))} placeholder="Ajouter un message..." className="mt-2 h-10 w-full rounded-xl border border-white/70 bg-white/55 px-3 text-sm text-[#1E1B4B] outline-none placeholder:text-[#514B78]/65"/>
        <div className="mt-4 flex gap-4 overflow-x-auto pb-3">
          {filtered.map(contact => <button key={contact.id} disabled={!!busy || sent.includes(contact.id)} onClick={() => void sendTo(contact)} className="flex w-[68px] shrink-0 flex-col items-center gap-1 text-center disabled:opacity-60">
            <span className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full moshi-gradient p-[2px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gray-100 text-sm font-bold">{contact.avatar_url ? <img src={contact.avatar_url} alt="" className="h-full w-full object-cover"/> : (contact.username || contact.full_name || "?").slice(0,1).toUpperCase()}</span>
              {sent.includes(contact.id) && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-white/90 text-gray-900"><Check size={23}/></span>}
            </span>
            <span className="w-full truncate text-[11px]">{contact.username ? "@"+contact.username : contact.full_name}</span>
            <span className="text-[10px] text-moshi-purple">{sent.includes(contact.id) ? "Envoyé ✓" : busy === contact.id ? "Envoi…" : ""}</span>
          </button>)}
          {!filtered.length && <p className="py-4 text-xs text-gray-500">{contacts.length ? "Aucun contact trouvé." : "Suis des comptes pour partager avec eux ici."}</p>}
        </div>
        <div className="border-t border-[#1E1B4B]/10 pt-4">
          <p className="mb-3 text-xs font-extrabold tracking-wider text-[#514B78]">PARTAGER</p>
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-[#514B78]/75">Réseaux sociaux</p>
          <div className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {([
              { name: "Instagram" as const, bg: "bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600", url: "https://www.instagram.com/direct/inbox/", channel: "instagram" },
              { name: "Facebook" as const, bg: "bg-[#1877F2]", url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, channel: "facebook" },
              { name: "YouTube" as const, bg: "bg-[#FF0033]", url: "https://www.youtube.com/", channel: "youtube" },
              { name: "Snapchat" as const, bg: "bg-[#FFFC00] text-black", url: "https://www.snapchat.com/", channel: "snapchat" },
              { name: "WhatsApp" as const, bg: "bg-[#25D366]", url: `https://wa.me/?text=${encodeURIComponent(shareUrl)}`, channel: "whatsapp" },
            ]).map(item => <button key={item.name} onClick={() => act(item.channel, async () => {
              if (item.name === "Instagram" || item.name === "YouTube" || item.name === "Snapchat") {
                await navigator.clipboard.writeText(shareUrl);
              }
              const opened = window.open(item.url, "_blank", "noopener,noreferrer");
              if (!opened) throw new Error("Ouverture de l’application bloquée.");
              await recordShare(item.channel);
            })} disabled={!!busy} className="flex h-12 min-w-[132px] shrink-0 snap-start items-center gap-2 rounded-xl border border-white/80 bg-white/60 px-3 text-left shadow-sm disabled:opacity-50">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white ${item.bg}`}><SocialLogo name={item.name}/></span>
              <span className="text-xs font-semibold text-[#1E1B4B]">{item.name}</span>
            </button>)}
          </div>
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-[#514B78]/75">Autres partages</p>
          <div className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button onClick={copyLink} disabled={!!busy} className="flex h-12 min-w-[142px] shrink-0 snap-start items-center gap-2 rounded-xl border border-white/80 bg-white/60 px-3 text-left shadow-sm disabled:opacity-50"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/70 bg-white/80 text-[#514B78]"><Copy size={19}/></span><span className="text-xs font-semibold text-[#1E1B4B]">Copier le lien</span></button>
            <button onClick={() => external("sms", `sms:?&body=${encodeURIComponent(shareUrl)}`)} disabled={!!busy} className="flex h-12 min-w-[110px] shrink-0 snap-start items-center gap-2 rounded-xl border border-white/80 bg-white/60 px-3 text-left shadow-sm disabled:opacity-50"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-800"><MessageCircle size={19}/></span><span className="text-xs font-semibold text-[#1E1B4B]">SMS</span></button>
            <button onClick={() => act("native", async () => { if (!navigator.share) throw new Error("Partage système indisponible"); await navigator.share({ title: "Vidéo Moshi", url: shareUrl }); await recordShare("native"); })} disabled={!!busy} className="flex h-12 min-w-[110px] shrink-0 snap-start items-center gap-2 rounded-xl border border-white/80 bg-white/60 px-3 text-left shadow-sm disabled:opacity-50"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-800"><Share2 size={19}/></span><span className="text-xs font-semibold text-[#1E1B4B]">Plus</span></button>
          </div>
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-[#514B78]/75">Actions sur la vidéo</p>
          <div className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              {label:"Republier",icon:Repeat2,fn:()=>act("repost",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_reposts").insert({video_id:videoId,user_id:userId,comment:note.trim()||null});if(error)throw error;await recordShare("repost");})},
              {label:"Ajouter à la Story",icon:BookOpen,fn:()=>act("story",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("stories").insert({user_id:userId,media_url:videoUrl,media_type:"video",caption:"Vidéo partagée sur Moshi",expires_at:new Date(Date.now()+86400000).toISOString()});if(error)throw error;await recordShare("story");})},
              {label:"Télécharger",icon:Download,fn:()=>act("download",async()=>{if(!allowDownload)throw new Error("download disabled");await downloadWithWatermark("/api/videos/"+videoId+"?download=1",creatorUsername);await recordShare("download");}),disabled:!allowDownload},
              {label:"Duo",icon:Users,fn:()=>setError("La création Duo nécessite encore son écran d’enregistrement dédié.")},
              {label:"Collage",icon:BookOpen,fn:()=>setError("La création Collage nécessite encore son éditeur vidéo dédié.")},
              {label:"Signaler",icon:Flag,fn:()=>act("report",async()=>{if(!userId)throw new Error("auth");const reason=window.prompt("Motif : spam, harcèlement, nudité, violence, désinformation, droits d’auteur ou autre","other")||"";if(!reason)return;const normalized=reason.toLowerCase().includes("spam")?"spam":reason.toLowerCase().includes("harc")?"harassment":reason.toLowerCase().includes("nud")?"nudity":reason.toLowerCase().includes("viol")?"violence":reason.toLowerCase().includes("dés")?"misinformation":reason.toLowerCase().includes("droit")?"copyright":"other";const {error}=await supabase.from("video_reports").insert({video_id:videoId,reporter_id:userId,reason:normalized});if(error)throw error;})},
              {label:"Pas intéressé(e)",icon:EyeOff,fn:()=>act("hide",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_hidden").upsert({video_id:videoId,user_id:userId,reason:"not_interested"});if(error)throw error;onHide();onClose();})},
              ...(isOwner ? [{label:"Promouvoir",icon:Megaphone,fn:()=>{window.location.href="/promote?video="+videoId;}}] : []),
            ].map(item=><button key={item.label} onClick={item.fn} disabled={!!busy || ("disabled" in item && !!item.disabled)} className="flex h-12 min-w-[150px] shrink-0 snap-start items-center gap-2 rounded-xl border border-white/80 bg-white/60 px-3 text-left shadow-sm disabled:opacity-30"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-800"><item.icon size={19}/></span><span className="text-xs font-semibold leading-tight text-[#1E1B4B]">{item.label}</span></button>)}
          </div>
          {!allowDownload && <p className="mt-2 text-[10px] text-gray-400">Le créateur n’autorise pas le téléchargement.</p>}
          <p className="mt-3 text-[10px] text-gray-400">Pour Instagram, YouTube et Snapchat, le lien est copié avant l’ouverture de l’application afin que tu puisses le coller dans ta publication ou ton message.</p>
        </div>
        {error && <p role="alert" className="mt-3 rounded-xl border border-[#FF2D55]/20 bg-[#FF2D55]/10 px-3 py-2 text-xs text-[#A71945]">{error}</p>}
      </section>
    </>, document.body
  );
}
