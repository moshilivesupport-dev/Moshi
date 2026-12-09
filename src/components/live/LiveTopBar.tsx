"use client";

import Image from "next/image";
import Link from "next/link";
import { Crown, Eye, Heart, Power, User, X } from "lucide-react";

import VerifiedBadge from "@/components/ui/VerifiedBadge";
import LiveRoleBadge from "@/components/live/LiveRoleBadge";
import { getFlag } from "@/lib/utils";

export type TopDonor = {
  id: string;
  username?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
};

type Props = {
  liveId: string;
  hostId: string;
  hostName: string;
  hostAvatar?: string | null;
  hostCountry?: string | null;
  hostVerified?: boolean;
  isHost: boolean;
  isModerator: boolean;
  likeCount: number;
  viewerCount: number;
  topDonors: TopDonor[];
  isFollowing: boolean;
  followLoading: boolean;
  followConfirmationVisible: boolean;
  onFollow: () => void;
  onClose: () => void;
  /** Logo Moshi (le M) en PNG transparent. */
  logoSrc?: string;
};

function Avatar({
  src,
  name,
  size,
}: {
  src?: string | null;
  name: string;
  size: number;
}) {
  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-full bg-zinc-800"
      style={{ width: size, height: size }}
    >
      {src ? (
        <Image src={src} alt={name} fill className="object-cover" unoptimized />
      ) : (
        <span className="flex h-full items-center justify-center text-[11px] font-bold text-white">
          {name.charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export default function LiveTopBar({
  liveId,
  hostId,
  hostName,
  hostAvatar,
  hostCountry,
  hostVerified,
  isHost,
  isModerator,
  likeCount,
  viewerCount,
  topDonors,
  isFollowing,
  followLoading,
  followConfirmationVisible,
  onFollow,
  onClose,
  logoSrc = "/brand/moshi-mark.png",
}: Props) {
  const showFollow = !isHost && (!isFollowing || followConfirmationVisible);

  return (
    <header className="pointer-events-none absolute left-0 right-0 top-0 z-30 px-3 pt-[max(env(safe-area-inset-top),12px)]">
      {/* Ligne 1 : hôte à gauche, spectateurs et fermeture à droite */}
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex min-w-0 max-w-[58%] items-center gap-2 rounded-full bg-black/40 p-1 pr-2 backdrop-blur-xl">
          <Link
            href={`/profile/${hostId}?returnToLive=${liveId}`}
            aria-label={`Voir le profil de ${hostName}`}
            className="relative shrink-0"
          >
            <span className="block rounded-full bg-gradient-to-br from-moshi-purple via-moshi-pink to-moshi-pink p-[2px]">
              <span className="block rounded-full bg-black p-[1.5px]">
                <Avatar src={hostAvatar} name={hostName} size={34} />
              </span>
            </span>
            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-[4px] bg-gradient-to-r from-moshi-pink to-moshi-purple px-1 text-[7px] font-black leading-[11px] text-white">
              LIVE
            </span>
          </Link>

          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <p className="max-w-[110px] truncate text-[12px] font-bold text-white">
                {hostName === "Hôte" ? hostName : `@${hostName}`}
              </p>
              {hostVerified && <VerifiedBadge size={14} />}
              {isHost && <LiveRoleBadge role="host" compact />}
            </div>
            <p className="mt-0.5 text-[10px] leading-none text-white/70">
              {likeCount.toLocaleString("fr-FR")} J’aime
            </p>
          </div>

          {isHost && (
            <span className="ml-1 flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[13px] font-extrabold text-moshi-pink">
              <Heart size={16} className="fill-moshi-pink text-moshi-pink" />
              {likeCount.toLocaleString("fr-FR")}
            </span>
          )}

          {showFollow && (
            <button
              type="button"
              onClick={onFollow}
              disabled={followLoading || isFollowing}
              className={
                "ml-1 shrink-0 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-white transition-all duration-300 disabled:opacity-70 " +
                (isFollowing
                  ? "bg-white/15"
                  : "bg-moshi-gradient")
              }
            >
              {followLoading ? "…" : isFollowing ? "Suivi ✓" : "Suivre"}
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <div className="flex -space-x-2">
            {topDonors.slice(0, 3).map((donor) => (
              <span
                key={donor.id}
                className="block rounded-full border-2 border-black"
              >
                <Avatar
                  src={donor.avatar_url}
                  name={donor.username || donor.full_name || "?"}
                  size={26}
                />
              </span>
            ))}
          </div>
          <div className="flex h-8 items-center gap-1 rounded-full bg-black/40 px-2.5 text-[11px] font-semibold backdrop-blur-xl">
            {isHost ? <User size={14} className="text-white/85" /> : <Eye size={13} className="text-white/85" />}
            <span className="tabular-nums">
              {viewerCount.toLocaleString("fr-FR")}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHost ? "Quitter et terminer le live" : "Quitter le live"}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-xl"
          >
            {isHost ? <Power size={19} /> : <X size={19} />}
          </button>
        </div>
      </div>

      {/* Ligne 2 : classement des donateurs, drapeau, identité Moshi */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-black/35 py-1 pl-2.5 pr-3 text-[11px] font-semibold text-white/90 backdrop-blur-xl">
            <Crown size={12} className="fill-amber-400 text-amber-300" />
            Top donateurs
            {topDonors.length > 0 && (
              <span className="text-white/55">{topDonors.length}</span>
            )}
          </div>
          {hostCountry && (
            <span className="rounded-full bg-black/35 px-2 py-1 text-[11px] text-white/80 backdrop-blur-xl">
              {getFlag(hostCountry)}
            </span>
          )}
          {isModerator && !isHost && (
            <span className="rounded-full bg-violet-500/25 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-xl">
              Modérateur
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 rounded-full bg-black/35 py-1 pl-2.5 pr-1.5 backdrop-blur-xl">
          {logoSrc ? (
            <Image
              src={logoSrc}
              alt="Moshi"
              width={52}
              height={16}
              className="h-4 w-auto"
              unoptimized
            />
          ) : (
            <span className="bg-gradient-to-r from-moshi-pink via-moshi-purple to-moshi-blue bg-clip-text text-[13px] font-black lowercase tracking-tight text-transparent">
              moshi
            </span>
          )}
          <span className="rounded-full bg-gradient-to-r from-moshi-pink to-moshi-purple px-1.5 py-[1px] text-[9px] font-black text-white">
            LIVE
          </span>
        </div>
      </div>
    </header>
  );
}
