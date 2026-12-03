"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, Search, Copy, Send, Repeat2, Flag, EyeOff, Download, BookOpen, Megaphone, MessageCircle, Share2, Check, Users, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Contact = { id: string; username: string | null; full_name: string | null; avatar_url: string | null };

export default function SendToSheet({ videoId, videoUrl, allowDownload, isOwner, onClose, onShared, onHide }: {
  videoId: string; videoUrl: string; allowDownload: boolean; isOwner: boolean;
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
  const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/video/${videoId}` : `/video/${videoId}`;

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

  const recordShare = async (channel: string) => {
    const { error: shareError } = await supabase.from("video_shares").insert({ video_id: videoId, user_id: userId, channel });
    if (shareError) throw shareError;
    const { error: countError } = await supabase.rpc("increment_video_share", { p_video_id: videoId });
    // RPC logs an in-app share; if it fails, retain the channel record and report it.
    if (countError) console.warn("Compteur de partage à synchroniser :", countError);
    onShared();
  };

  const sendTo = async (contact: Contact) => {
    if (!userId) { setError("Connecte-toi pour envoyer cette vidéo."); return; }
    setBusy(contact.id); setError("");
    try {
      const pair = [userId, contact.id].sort().join(":");
      let { data: conversation, error: convError } = await supabase.from("conversations").select("id").eq("direct_pair_key", pair).maybeSingle();
      if (convError) throw convError;
      if (!conversation) {
        const created = await supabase.from("conversations").insert({ type: "direct", created_by: userId, direct_pair_key: pair }).select("id").single();
        if (created.error) throw created.error;
        conversation = created.data;
      }
      const { error: messageError } = await supabase.from("messages").insert({
        conversation_id: conversation.id, sender_id: userId, receiver_id: contact.id,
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
  const external = (channel: string, url: string) => act(channel, async () => { window.open(url, "_blank", "noopener,noreferrer"); await recordShare(channel); });

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <button aria-label="Fermer Envoyer à" onClick={onClose} className="fixed inset-0 z-[100] bg-black/45" />
      <section role="dialog" aria-modal="true" aria-label="Envoyer à" className="fixed inset-x-0 bottom-0 z-[101] max-h-[78dvh] overflow-y-auto rounded-t-[28px] bg-[#15131c] px-4 pb-[calc(18px+env(safe-area-inset-bottom))] pt-3 text-white shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
        <header className="flex items-center justify-between">
          <Search size={21} className="text-white/80" />
          <h2 className="text-base font-extrabold">Envoyer à</h2>
          <button onClick={onClose} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><X size={20}/></button>
        </header>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/10 px-3">
          <Search size={16} className="text-white/50"/>
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un contact" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/45"/>
        </div>
        <input value={note} onChange={e => setNote(e.target.value.slice(0,180))} placeholder="Ajouter un message..." className="mt-2 h-10 w-full rounded-xl bg-white/10 px-3 text-sm outline-none placeholder:text-white/45"/>
        <div className="mt-4 flex gap-4 overflow-x-auto pb-3">
          {filtered.map(contact => <button key={contact.id} disabled={!!busy || sent.includes(contact.id)} onClick={() => void sendTo(contact)} className="flex w-[68px] shrink-0 flex-col items-center gap-1 text-center disabled:opacity-60">
            <span className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-500 via-pink-500 to-sky-400 p-[2px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#302b39] text-sm font-bold">{contact.avatar_url ? <img src={contact.avatar_url} alt="" className="h-full w-full object-cover"/> : (contact.username || contact.full_name || "?").slice(0,1).toUpperCase()}</span>
              {sent.includes(contact.id) && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60"><Check size={23}/></span>}
            </span>
            <span className="w-full truncate text-[11px]">{contact.username ? "@"+contact.username : contact.full_name}</span>
            <span className="text-[10px] text-emerald-300">{sent.includes(contact.id) ? "Envoyé ✓" : busy === contact.id ? "Envoi…" : ""}</span>
          </button>)}
          {!filtered.length && <p className="py-4 text-xs text-white/55">{contacts.length ? "Aucun contact trouvé." : "Suis des comptes pour partager avec eux ici."}</p>}
        </div>
        <div className="border-t border-white/10 pt-4">
          <p className="mb-3 text-xs font-bold text-white/55">PARTAGER</p>
          <div className="flex gap-3 overflow-x-auto pb-3">
            {[
              {label:"Republier",icon:Repeat2,fn:()=>act("repost",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_reposts").insert({video_id:videoId,user_id:userId,comment:note.trim()||null});if(error)throw error;onShared();})},
              {label:"Copier le lien",icon:Copy,fn:copyLink},
              {label:"WhatsApp",icon:MessageCircle,fn:()=>external("whatsapp",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Statut WhatsApp",icon:Smartphone,fn:()=>external("whatsapp_status",`https://wa.me/?text=${encodeURIComponent(shareUrl)}`)},
              {label:"Instagram Direct",icon:Send,fn:()=>external("instagram",`https://www.instagram.com/direct/inbox/`)},
              {label:"Snapchat",icon:Share2,fn:()=>copyLink},
              {label:"SMS",icon:MessageCircle,fn:()=>external("sms",`sms:?body=${encodeURIComponent(shareUrl)}`)},
              {label:"Plus",icon:Share2,fn:()=>act("native",async()=>{if(!navigator.share)throw new Error("Partage système indisponible");await navigator.share({title:"Vidéo Moshi",url:shareUrl});await recordShare("native");})}
            ].map(item=><button key={item.label} onClick={item.fn} disabled={!!busy} className="flex w-[72px] shrink-0 flex-col items-center gap-2 text-center disabled:opacity-50"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 via-pink-500 to-sky-500"><item.icon size={23}/></span><span className="text-[10px] leading-tight">{item.label}</span></button>)}
          </div>
        </div>
        <div className="border-t border-white/10 pt-4">
          <p className="mb-3 text-xs font-bold text-white/55">AUTRES ACTIONS</p>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {[
              {label:"Signaler",icon:Flag,fn:()=>act("report",async()=>{if(!userId)throw new Error("auth");const reason=window.prompt("Motif : spam, harcèlement, nudité, violence, désinformation, droits d’auteur ou autre","other")||"";if(!reason)return;const normalized=reason.toLowerCase().includes("spam")?"spam":reason.toLowerCase().includes("harc")?"harassment":reason.toLowerCase().includes("nud")?"nudity":reason.toLowerCase().includes("viol")?"violence":reason.toLowerCase().includes("dés")?"misinformation":reason.toLowerCase().includes("droit")?"copyright":"other";const {error}=await supabase.from("video_reports").insert({video_id:videoId,reporter_id:userId,reason:normalized});if(error)throw error;})},
              {label:"Pas intéressé(e)",icon:EyeOff,fn:()=>act("hide",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("video_hidden").upsert({video_id:videoId,user_id:userId,reason:"not_interested"});if(error)throw error;onHide();onClose();})},
              {label:"Télécharger",icon:Download,fn:()=>act("download",async()=>{if(!allowDownload)throw new Error("download disabled");const a=document.createElement("a");a.href=`/api/videos/${videoId}?download=1`;a.download="moshi-video.mp4";a.click();await recordShare("download");}) ,disabled:!allowDownload},
              {label:"Ajouter à la Story",icon:BookOpen,fn:()=>act("story",async()=>{if(!userId)throw new Error("auth");const {error}=await supabase.from("stories").insert({user_id:userId,media_url:shareUrl,media_type:"video",caption:"Vidéo partagée sur Moshi",expires_at:new Date(Date.now()+86400000).toISOString()});if(error)throw error;await recordShare("story");})},
              ...(isOwner ? [{label:"Promouvoir",icon:Megaphone,fn:async()=>{window.location.href=`/promote?video=${videoId}`;}}] : [])
            ].map(item=><button key={item.label} onClick={item.fn} disabled={!!busy || ("disabled" in item && !!item.disabled)} className="flex w-[78px] shrink-0 flex-col items-center gap-2 text-center disabled:opacity-30"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#302d37] text-white"><item.icon size={22}/></span><span className="text-[10px] leading-tight">{item.label}</span></button>)}
          </div>
          {!allowDownload && <p className="mt-2 text-[10px] text-white/40">Le créateur n’autorise pas le téléchargement.</p>}
        </div>
        {error && <p role="alert" className="mt-3 rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{error}</p>}
      </section>
    </>, document.body
  );
}
