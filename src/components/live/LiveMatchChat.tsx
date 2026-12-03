
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { Send, Loader2, Gift, Share2, MoreHorizontal, Smile, Zap } from "lucide-react";
import type { RealtimeChannel } from "@supabase/supabase-js";

type ChatMessage = {
  id: string;
  userId: string;
  name: string;
  avatar: string | null;
  text: string;
  createdAt: number;
};

type Props = {
  liveId: string;
  onGiftClick?: () => void;
  onShareClick?: () => void;
  onMoreClick?: () => void;
  onBoosterClick?: () => void;
  teamAUserId?: string;
  teamBUserId?: string;
};

export default function LiveMatchChat({ liveId, onGiftClick, onShareClick, onMoreClick, onBoosterClick, teamAUserId, teamBUserId }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [message, setMessage] = useState("");
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("Spectateur");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadIdentity() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (cancelled || !user) return;

      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("username,full_name,avatar_url")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      setUserName(
        profile?.full_name || profile?.username || "Spectateur"
      );
      setAvatar(profile?.avatar_url || null);
    }

    void loadIdentity();

    return () => {
      cancelled = true;
    };
  }, [supabase]);

  useEffect(() => {
    if (!liveId) return;

    let cancelled = false;

    const channel = supabase
      .channel(`live-match-chat-${liveId}`, {
        config: {
          broadcast: {
            self: false,
          },
        },
      })
      .on("broadcast", { event: "message" }, ({ payload }) => {
        const incoming = payload as ChatMessage;

        if (
          !incoming?.id ||
          !incoming?.text ||
          !incoming?.userId
        ) {
          return;
        }

        setMessages((previous) => {
          if (previous.some((item) => item.id === incoming.id)) {
            return previous;
          }

          return [...previous, incoming].slice(-60);
        });
      })
      .subscribe((status) => {
        if (cancelled) return;
        setReady(status === "SUBSCRIBED");
      });

    channelRef.current = channel;

    return () => {
      cancelled = true;
      channelRef.current = null;
      setReady(false);
      void supabase.removeChannel(channel);
    };
  }, [liveId, supabase]);

  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  const sendMessage = useCallback(async () => {
    const text = message.trim();

    if (!text || !userId || !ready || sending) return;

    const channel = channelRef.current;
    if (!channel) return;

    const outgoing: ChatMessage = {
      id: crypto.randomUUID(),
      userId,
      name: userName,
      avatar,
      text: text.slice(0, 300),
      createdAt: Date.now(),
    };

    setSending(true);
    setMessage("");

    setMessages((previous) =>
      [...previous, outgoing].slice(-60)
    );

    try {
      const result = await channel.send({
        type: "broadcast",
        event: "message",
        payload: outgoing,
      });

      if (result !== "ok") {
        setMessages((previous) =>
          previous.filter((item) => item.id !== outgoing.id)
        );
        setMessage(text);
      }
    } catch (error) {
      console.error("Envoi du message Match Live :", error);

      setMessages((previous) =>
        previous.filter((item) => item.id !== outgoing.id)
      );
      setMessage(text);
    } finally {
      setSending(false);
    }
  }, [message, userId, ready, sending, userName, avatar]);

  return (
    <section className="pointer-events-auto absolute bottom-[max(env(safe-area-inset-bottom),10px)] left-3 right-3 z-30 mx-auto flex max-w-2xl flex-col">
      <div className="mb-2 flex max-h-[20dvh] w-[72%] flex-col justify-end gap-1.5 overflow-y-auto [mask-image:linear-gradient(to_top,black_78%,transparent_100%)] [scrollbar-width:none]">
        {messages.slice(-12).map((item) => (
          <div key={item.id} className="flex items-end gap-1.5">
            <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full border border-white/20 bg-black/70">
              {item.avatar ? <Image src={item.avatar} alt="" fill unoptimized className="object-cover" /> : <span className="flex h-full items-center justify-center text-[9px] font-bold">{item.name.charAt(0).toUpperCase()}</span>}
            </div>
            <p className="max-w-[90%] rounded-2xl bg-black/40 px-2.5 py-1.5 text-[12px] leading-snug text-white backdrop-blur-md">
              <span className={`mr-1 font-extrabold ${item.userId === teamAUserId ? "text-fuchsia-200" : item.userId === teamBUserId ? "text-sky-200" : "text-white/85"}`}>{item.name}</span>{item.text}
            </p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
        <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-white/20 bg-white/15 px-3 backdrop-blur-xl">
          <Smile size={16} className="shrink-0 text-white/70" />
          <input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={300} placeholder={userId ? "Ajouter un commentaire…" : "Connecte-toi pour commenter"} disabled={!userId || !ready || sending} className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/55 disabled:opacity-50" />
          <button type="submit" disabled={!message.trim() || !userId || !ready || sending} aria-label="Envoyer le commentaire" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40">
            {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
        <button type="button" onClick={onGiftClick} aria-label="Cadeaux" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-violet-600 to-pink-500 text-white"><Gift size={20}/></button>
        <button type="button" onClick={onBoosterClick} aria-label="Boosters" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-fuchsia-200/25 bg-gradient-to-br from-violet-600 via-fuchsia-500 to-sky-500 text-white shadow-[0_0_16px_rgba(217,70,239,.22)]"><Zap size={20}/></button>
        <button type="button" onClick={onShareClick} aria-label="Partager" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><Share2 size={19}/></button>
        <button type="button" onClick={onMoreClick} aria-label="Plus" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-xl"><MoreHorizontal size={21}/></button>
      </form>
    </section>
  );}
