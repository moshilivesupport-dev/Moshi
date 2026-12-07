"use client";

import Image from "next/image";
import { Check, Clock, Heart, UserPlus } from "lucide-react";

import { formatDuration } from "@/components/live/LiveEndHostScreen";

type Props = {
  hostName: string;
  hostAvatar?: string | null;
  durationSeconds: number | null;
  likes: number;
  canFollow: boolean;
  isFollowing: boolean;
  followLoading: boolean;
  onFollow: () => void;
  onClose: () => void;
};

/** Écran affiché aux spectateurs quand l'hôte termine le live. */
export default function LiveEndViewerScreen({ hostName, hostAvatar, durationSeconds, likes, canFollow, isFollowing, followLoading, onFollow, onClose }: Props) {
  return (
    <main className="fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-y-auto bg-gradient-to-b from-black via-[#111111] to-black px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),24px)] text-center text-white">
      <span className="relative block h-24 w-24 overflow-hidden rounded-full bg-zinc-800 ring-4 ring-moshi-pink/60">
        {hostAvatar ? <Image src={hostAvatar} alt={hostName} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-3xl font-extrabold">{hostName.charAt(0).toUpperCase()}</span>}
      </span>
      <h1 className="mt-5 text-2xl font-extrabold">Le live est terminé</h1>
      <p className="mt-1 text-sm text-white/60">{hostName} a mis fin au direct. Merci d’avoir participé !</p>

      <div className="mt-6 flex items-center gap-3">
        {durationSeconds != null && (
          <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-bold">
            <Clock size={14} className="text-moshi-pink" /> {formatDuration(durationSeconds)}
          </span>
        )}
        <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-bold">
          <Heart size={14} className="fill-moshi-pink text-moshi-pink" /> {likes.toLocaleString("fr-FR")}
        </span>
      </div>

      <div className="mt-8 w-full max-w-xs space-y-3">
        {canFollow && (
          <button
            type="button"
            disabled={followLoading || isFollowing}
            onClick={onFollow}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-moshi-gradient py-3.5 text-sm font-extrabold disabled:opacity-70"
          >
            {isFollowing ? <Check size={17} /> : <UserPlus size={17} />}
            {isFollowing ? "Abonné" : `Suivre ${hostName}`}
          </button>
        )}
        <button type="button" onClick={onClose} className="w-full rounded-full bg-white/10 py-3.5 text-sm font-bold">
          Retour à l’accueil
        </button>
      </div>
    </main>
  );
}
