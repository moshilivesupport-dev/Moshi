"use client";

import Image from "next/image";
import { Clock, Eye, Gift, Heart, ShoppingBag, UserPlus } from "lucide-react";

export type HostEndStats = {
  durationSeconds: number;
  peakViewers: number;
  likes: number;
  newFollowers: number;
  giftCoins: number;
  giftCount: number;
  /** null = live simple, ou ventes non disponibles. */
  sales: { count: number; amount: number | null } | null;
  showSales: boolean;
};

type Props = {
  hostName: string;
  hostAvatar?: string | null;
  stats: HostEndStats;
  onClose: () => void;
};

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

const nf = (value: number) => value.toLocaleString("fr-FR");

/** Écran de fin pour l'hôte : bilan du direct. */
export default function LiveEndHostScreen({ hostName, hostAvatar, stats, onClose }: Props) {
  const cells = [
    { icon: Clock, label: "Durée", value: formatDuration(stats.durationSeconds) },
    { icon: Eye, label: "Pic de spectateurs", value: nf(stats.peakViewers) },
    { icon: Heart, label: "J’aime", value: nf(stats.likes) },
    { icon: UserPlus, label: "Nouveaux abonnés", value: `${stats.newFollowers > 0 ? "+" : ""}${nf(stats.newFollowers)}` },
    { icon: Gift, label: "Cadeaux", value: `${nf(stats.giftCoins)} pièces`, hint: `${nf(stats.giftCount)} cadeau${stats.giftCount > 1 ? "x" : ""}` },
    ...(stats.showSales
      ? [
          {
            icon: ShoppingBag,
            label: "Ventes",
            value: stats.sales ? `${nf(stats.sales.count)} commande${stats.sales.count > 1 ? "s" : ""}` : "—",
            hint: stats.sales?.amount != null ? `${nf(stats.sales.amount)} FCFA` : undefined,
          },
        ]
      : []),
  ];

  return (
    <main className="fixed inset-0 z-[200] flex flex-col items-center overflow-y-auto bg-gradient-to-b from-black via-[#111111] to-black px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),40px)] text-white">
      <span className="relative block h-20 w-20 overflow-hidden rounded-full bg-zinc-800 ring-4 ring-moshi-pink/60">
        {hostAvatar ? <Image src={hostAvatar} alt={hostName} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-2xl font-extrabold">{hostName.charAt(0).toUpperCase()}</span>}
      </span>
      <h1 className="mt-4 text-2xl font-extrabold">Ton live est terminé</h1>
      <p className="mt-1 text-sm text-white/60">Bravo {hostName} ! Voici le bilan de ton direct.</p>

      <div className="mt-7 grid w-full max-w-md grid-cols-2 gap-3">
        {cells.map(({ icon: Icon, label, value, hint }) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <Icon size={18} className="text-moshi-pink" />
            <p className="mt-2 text-xl font-extrabold leading-tight">{value}</p>
            {hint && <p className="text-[11px] text-white/55">{hint}</p>}
            <p className="mt-0.5 text-[11px] text-white/55">{label}</p>
          </div>
        ))}
      </div>

      <button type="button" onClick={onClose} className="mt-8 w-full max-w-md rounded-full bg-moshi-gradient py-3.5 text-sm font-extrabold">
        Terminé
      </button>
    </main>
  );
}
