"use client";

import Image from "next/image";
import { Users, X } from "lucide-react";
import VerifiedBadge from "@/components/ui/VerifiedBadge";

export type LiveViewer = {
  id: string;
  userId: string | null;
  name: string;
  avatar: string | null;
  isVerified?: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  viewers: LiveViewer[];
  /** Nombre total affiché par le live (peut être supérieur à la liste : invités non connectés). */
  totalCount: number;
  canManage: boolean;
  moderatorIds: string[];
  currentUserId: string | null;
  mutedIds: string[];
  onMute: (viewer: LiveViewer) => void;
  onBlock: (viewer: LiveViewer) => void;
};

export default function LiveViewersSheet({
  open,
  onClose,
  viewers,
  totalCount,
  canManage,
  moderatorIds,
  currentUserId,
  mutedIds,
  onMute,
  onBlock,
}: Props) {
  if (!open) return null;

  return (
    <div className="absolute inset-0 z-[85] flex items-end bg-black/65" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Spectateurs"
        data-no-heart
        className="flex max-h-[65dvh] w-full flex-col rounded-t-3xl border-t border-white/10 bg-zinc-950 p-3 pb-[max(env(safe-area-inset-bottom),12px)] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={19} />
            <h2 className="text-lg font-extrabold">Spectateurs</h2>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold">{Math.max(totalCount, viewers.length)}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
            <X size={17} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {viewers.length === 0 ? (
            <p className="rounded-2xl bg-white/5 p-5 text-center text-sm text-white/60">Personne d’autre n’est dans le live pour l’instant.</p>
          ) : (
            viewers.map((viewer) => {
              const isMod = !!viewer.userId && moderatorIds.includes(viewer.userId);
              const isMuted = !!viewer.userId && mutedIds.includes(viewer.userId);
              const canAct = canManage && !!viewer.userId && viewer.userId !== currentUserId && !isMod;

              return (
                <div key={viewer.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-2.5">
                  <span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                    {viewer.avatar ? (
                      <Image src={viewer.avatar} alt={viewer.name} fill className="object-cover" unoptimized />
                    ) : (
                      <span className="flex h-full items-center justify-center text-sm font-bold">{viewer.name.charAt(0).toUpperCase()}</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1"><span className="truncate text-sm font-bold">{viewer.name}</span>{viewer.isVerified && <VerifiedBadge size={14} />}</span>
                    {(isMod || isMuted) && (
                      <span className="block text-[10px] text-white/50">{isMod ? "Modérateur" : "Commentaires coupés"}</span>
                    )}
                  </span>
                  {canAct && (
                    <>
                      <button type="button" onClick={() => onMute(viewer)} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold active:scale-95">
                        {isMuted ? "Rétablir" : "Couper"}
                      </button>
                      <button type="button" onClick={() => onBlock(viewer)} className="rounded-full bg-red-500/15 px-3 py-1.5 text-[11px] font-bold text-red-300 active:scale-95">
                        Bloquer
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
