"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { Pin, ShieldCheck, X } from "lucide-react";

import LiveRoleBadge from "@/components/live/LiveRoleBadge";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import { cn } from "@/lib/utils";
import type { PinnedComment } from "@/lib/live/liveSettings";

export type LiveChatMessage = {
  id: string;
  name: string;
  text: string;
  avatar: string | null;
  isGift?: boolean;
  isJoin?: boolean;
  isActivity?: boolean;
  userId?: string;
  isVerified?: boolean;
};

type Props = {
  liveId: string;
  hostId: string;
  moderatorIds: string[];
  currentUserId: string | null;
  isHost: boolean;
  isModerator: boolean;
  messages: LiveChatMessage[];
  activeMenuId: string | null;
  onMenuChange: (id: string | null) => void;
  busy: boolean;
  onReply: (message: LiveChatMessage) => void;
  onReport: (message: LiveChatMessage) => void;
  onReportAuthor: (message: LiveChatMessage) => void;
  onFollowAuthor: (message: LiveChatMessage) => void;
  onTranslate: (message: LiveChatMessage) => void;
  onDelete: (message: LiveChatMessage) => void;
  /** Commentaire épinglé, affiché en haut du fil. */
  pinned?: PinnedComment | null;
  /** Hôte : peut épingler, couper et bloquer. */
  canHostActions?: boolean;
  mutedIds?: string[];
  onPin?: (message: LiveChatMessage) => void;
  onUnpin?: () => void;
  onMuteAuthor?: (message: LiveChatMessage) => void;
  onBlockAuthor?: (message: LiveChatMessage) => void;
  /** Distance entre le bas de l'écran et le chat (laisse la place à la carte produit). */
  bottom?: string;
};

export default function LiveChatFeed({
  liveId,
  hostId,
  moderatorIds,
  currentUserId,
  isHost,
  isModerator,
  messages,
  activeMenuId,
  onMenuChange,
  busy,
  onReply,
  onReport,
  onReportAuthor,
  onFollowAuthor,
  onTranslate,
  onDelete,
  pinned = null,
  canHostActions = false,
  mutedIds = [],
  onPin,
  onUnpin,
  onMuteAuthor,
  onBlockAuthor,
  bottom = "76px",
}: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const pressTimer = useRef<number | null>(null);
  const canModerate = isHost || isModerator;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const clearPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const roleOf = (userId?: string) => {
    if (!userId) return null;
    if (userId === hostId) return "host" as const;
    if (moderatorIds.includes(userId) || (isModerator && userId === currentUserId)) {
      return "moderator" as const;
    }
    return null;
  };

  const activeMessage = messages.find((m) => m.id === activeMenuId) ?? null;
  const canDeleteActive =
    !!activeMessage &&
    canModerate &&
    activeMessage.userId !== hostId &&
    !(activeMessage.userId && moderatorIds.includes(activeMessage.userId));

  const canActOnAuthor =
    canHostActions &&
    !!activeMessage?.userId &&
    activeMessage.userId !== hostId &&
    activeMessage.userId !== currentUserId &&
    !moderatorIds.includes(activeMessage.userId);
  const authorMuted = !!activeMessage?.userId && mutedIds.includes(activeMessage.userId);

  const sheetButton =
    "block w-full rounded-xl px-4 py-3 text-left text-sm font-semibold text-white active:bg-white/10 disabled:opacity-40";

  return (
    <>
      <section
        data-no-heart
        style={{ bottom }}
        className="pointer-events-none absolute left-3 z-30 isolate flex min-h-0 max-h-[34dvh] w-[min(76%,340px)] flex-col items-start justify-end gap-2 overflow-x-hidden overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_top,black_80%,transparent_100%)] [scrollbar-width:none]"
      >
        {pinned && (
          <div className="pointer-events-auto flex w-fit max-w-full shrink-0 items-start gap-2 rounded-2xl border border-moshi-pink/40 bg-gradient-to-r from-moshi-pink/45 to-moshi-purple/45 px-3 py-2 text-white backdrop-blur-md">
            <Pin size={13} className="mt-0.5 shrink-0 text-white" />
            <p className="min-w-0 break-words text-[12.5px] leading-snug">
              <span className="mr-1 font-extrabold">{pinned.name}</span>
              {pinned.text}
            </p>
            {canHostActions && onUnpin && (
              <button type="button" aria-label="Désépingler" onClick={(event) => { event.stopPropagation(); onUnpin(); }} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black/25">
                <X size={11} />
              </button>
            )}
          </div>
        )}

        {/* Message système fixe, comme sur TikTok Live */}
        <div className="w-fit max-w-full shrink-0 rounded-2xl bg-black/30 px-3 py-2 text-[12px] leading-snug text-white/85 backdrop-blur-md">
          <span className="font-extrabold text-moshi-pink">Bienvenue sur Moshi LIVE !</span>{" "}
          Sois respectueux. Les contenus illégaux, la violence et le harcèlement sont interdits.
        </div>

        {messages.slice(-40).map((message) => {
          const role = roleOf(message.userId);
          const interactive = !message.isJoin && !message.isActivity;

          return (
            <div
              key={message.id}
              onTouchStart={() => {
                if (!canModerate || !interactive) return;
                pressTimer.current = window.setTimeout(() => onMenuChange(message.id), 500);
              }}
              onTouchEnd={clearPress}
              onTouchMove={clearPress}
              onContextMenu={(event) => {
                if (!canModerate || !interactive) return;
                event.preventDefault();
                onMenuChange(message.id);
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (interactive) onMenuChange(message.id);
              }}
              className="pointer-events-auto w-fit max-w-full shrink-0"
            >
              {message.isJoin ? (
                <p className="px-1 text-[12px] text-white/70">
                  <span className="font-bold text-white/85">{message.name}</span>{" "}
                  {message.text || "a rejoint le live"}
                </p>
              ) : message.isActivity ? (
                <p className="w-fit rounded-full border border-white/10 bg-black/35 px-2.5 py-1 text-[11px] text-white/75 backdrop-blur-md">
                  <span className="font-bold text-white">{message.name.startsWith("@") ? message.name : `@${message.name}`}</span>{" "}
                  {message.text}
                </p>
              ) : (
                <div
                  className={cn(
                    "flex items-start gap-1.5 rounded-2xl px-2 py-1.5 backdrop-blur-md",
                    message.isGift
                      ? "bg-gradient-to-r from-moshi-pink/75 via-moshi-purple/70 to-moshi-blue/60"
                      : "bg-black/30"
                  )}
                >
                  <span className="relative mt-0.5 block h-6 w-6 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                    {message.avatar ? (
                      <Image src={message.avatar} alt={message.name} fill className="object-cover" unoptimized />
                    ) : (
                      <span className="flex h-full items-center justify-center text-[9px] font-bold">
                        {message.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <p className="min-w-0 break-words text-[13px] leading-snug text-white">
                    {role && (
                      <span className="mr-1 align-middle">
                        <LiveRoleBadge role={role} compact />
                      </span>
                    )}
                    <span
                      className={cn(
                        "mr-1 font-bold",
                        message.isGift ? "text-white" : "text-white/65"
                      )}
                    >
                      @{message.name}
                    </span>
                    {message.isVerified && <span className="mr-1 inline-flex align-middle"><VerifiedBadge size={13} /></span>}
                    {message.text}
                  </p>
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </section>

      {/* Feuille d'actions : évite que le menu soit coupé par la zone défilante */}
      {activeMessage && (
        <div
          className="absolute inset-0 z-[80] flex items-end bg-black/55"
          onClick={(event) => {
            event.stopPropagation();
            onMenuChange(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            className="w-full rounded-t-3xl border-t border-white/10 bg-[#111111] p-4 pb-[max(env(safe-area-inset-bottom),20px)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
              <span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                {activeMessage.avatar && (
                  <Image src={activeMessage.avatar} alt={activeMessage.name} fill className="object-cover" unoptimized />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-white">{activeMessage.name}</p>
                <p className="line-clamp-2 break-words text-xs text-white/65">{activeMessage.text}</p>
              </div>
            </div>

            <button type="button" className={sheetButton} onClick={() => onReply(activeMessage)}>
              Répondre
            </button>
            {activeMessage.userId && (
              <Link
                href={`/profile/${activeMessage.userId}?returnToLive=${encodeURIComponent(liveId)}`}
                onClick={() => onMenuChange(null)}
                className={sheetButton}
              >
                Voir le profil
              </Link>
            )}
            <button
              type="button"
              className={sheetButton}
              disabled={busy || !activeMessage.userId || activeMessage.userId === currentUserId}
              onClick={() => onFollowAuthor(activeMessage)}
            >
              Suivre / ne plus suivre
            </button>
            <button type="button" className={sheetButton} onClick={() => onTranslate(activeMessage)}>
              Traduire en français
            </button>
            <button type="button" className={sheetButton} disabled={busy} onClick={() => onReport(activeMessage)}>
              Signaler
            </button>
            {activeMessage.userId && activeMessage.userId !== currentUserId && (
              <button type="button" className={sheetButton} disabled={busy} onClick={() => onReportAuthor(activeMessage)}>
                Signaler cet utilisateur
              </button>
            )}
            {canHostActions && !activeMessage.isGift && onPin && (
              <button type="button" className={sheetButton} onClick={() => onPin(activeMessage)}>
                Épingler le commentaire
              </button>
            )}
            {canActOnAuthor && onMuteAuthor && (
              <button type="button" className={sheetButton} disabled={busy} onClick={() => onMuteAuthor(activeMessage)}>
                {authorMuted ? "Rétablir les commentaires de ce spectateur" : "Couper ce spectateur"}
              </button>
            )}
            {canActOnAuthor && onBlockAuthor && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onBlockAuthor(activeMessage)}
                className="block w-full rounded-xl px-4 py-3 text-left text-sm font-extrabold text-red-300 active:bg-red-500/10 disabled:opacity-40"
              >
                Bloquer ce spectateur
              </button>
            )}
            {canDeleteActive && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onDelete(activeMessage)}
                className="flex w-full items-center gap-2 rounded-xl px-4 py-3 text-left text-sm font-extrabold text-red-300 active:bg-red-500/10 disabled:opacity-40"
              >
                <ShieldCheck size={16} />
                Supprimer le commentaire
              </button>
            )}
          </section>
        </div>
      )}
    </>
  );
}
