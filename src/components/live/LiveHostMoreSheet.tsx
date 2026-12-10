"use client";

import { Camera, CameraOff, ClipboardList, Eye, Gift, HelpCircle, MessageCircle, Music, Settings, Share2, ShoppingBag, Sparkles, Store, Swords, SwitchCamera, UserPlus, Users } from "lucide-react";

import { LiveCard, LiveRoundTool, LiveRow, LiveSheet } from "@/components/live/LiveSheetKit";
import { formatDuration, type HostEndStats } from "@/components/live/LiveEndHostScreen";

type Props = {
  open: boolean;
  onClose: () => void;
  cameraEnabled: boolean;
  mediaReady: boolean;
  onToggleCamera: () => void;
  onBeauty: () => void;
  /** Statistiques du live en cours (null tant qu'elles se chargent). */
  stats: HostEndStats | null;
  onFlip: () => void;
  onSound: () => void;
  onGifts: () => void;
  onComment: () => void;
  onViewers: () => void;
  onQuestions: () => void;
  onShare: () => void;
  onShop?: () => void;
  onAdmin: () => void;
  onInvite: () => void;
  onGuests: () => void;
  onGuestRequests: () => void;
  onMatch: () => void;
  /** Live vendeur : choisir le produit épinglé, ouvrir la boutique du vendeur. */
  onProducts?: () => void;
  onSellerSpace?: () => void;
};

/** Feuille « … » de l'hôte : rangée de 4 boutons ronds, puis liste de lignes, puis paramètres d'administration. */
export default function LiveHostMoreSheet(p: Props) {
  const run = (fn: () => void) => () => {
    p.onClose();
    fn();
  };
  return (
    <LiveSheet open={p.open} onClose={p.onClose} label="Options de l’hôte">
      <div className="grid grid-cols-4 gap-1.5 px-1 pb-2 pt-2">
        <LiveRoundTool icon={<SwitchCamera size={22} />} label="Retourner" disabled={!p.mediaReady} onClick={p.onFlip} />
        <LiveRoundTool icon={p.cameraEnabled ? <Camera size={22} /> : <CameraOff size={22} />} label={p.cameraEnabled ? "Caméra" : "Caméra coupée"} disabled={!p.mediaReady} onClick={p.onToggleCamera} />
        <LiveRoundTool icon={<Music size={22} />} label="Sons" onClick={run(p.onSound)} />
        <LiveRoundTool icon={<Sparkles size={22} />} label="Embellir" onClick={run(p.onBeauty)} />
      </div>

      <div className="mb-2 rounded-2xl bg-gradient-to-br from-moshi-pink/30 to-moshi-purple/30 p-3">
        <p className="text-[12px] font-extrabold uppercase tracking-wider text-white/80">Statistiques du live</p>
        {p.stats ? (
          <>
            <p className="mt-1 text-[22px] font-extrabold leading-tight">{formatDuration(p.stats.durationSeconds)}</p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5 text-[11px] text-white/75">
              <span><b className="block text-[16px] text-white">{p.stats.peakViewers.toLocaleString("fr-FR")}</b>pic</span>
              <span><b className="block text-[16px] text-white">{p.stats.likes.toLocaleString("fr-FR")}</b>J’aime</span>
              <span><b className="block text-[16px] text-white">{p.stats.newFollowers.toLocaleString("fr-FR")}</b>abonnés</span>
              <span><b className="block text-[16px] text-white">{p.stats.giftCoins.toLocaleString("fr-FR")}</b>pièces</span>
            </div>
            {p.stats.sales && (
              <p className="mt-2 border-t border-white/15 pt-1.5 text-[11px]">
                <b>{p.stats.sales.count}</b> commande{p.stats.sales.count > 1 ? "s" : ""}
                {p.stats.sales.amount != null && <> · <b>{p.stats.sales.amount.toLocaleString("fr-FR")} FCFA</b></>}
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-[13px] text-white/70">Chargement…</p>
        )}
      </div>

      <LiveCard>
        <LiveRow icon={<Gift size={22} />} label="Cadeaux LIVE" onClick={run(p.onGifts)} />
        <LiveRow icon={<MessageCircle size={22} />} label="Commenter" onClick={run(p.onComment)} />
        <LiveRow icon={<Eye size={22} />} label="Spectateurs" onClick={run(p.onViewers)} />
        <LiveRow icon={<HelpCircle size={22} />} label="Questions" onClick={run(p.onQuestions)} />
        <LiveRow icon={<Share2 size={22} />} label="Partager le live" onClick={run(p.onShare)} />
        {p.onShop && <LiveRow icon={<ShoppingBag size={22} />} label="Boutique du live" onClick={run(p.onShop)} />}
      </LiveCard>

      <LiveCard>
        <LiveRow icon={<UserPlus size={22} />} label="Inviter" onClick={run(p.onInvite)} />
        <LiveRow icon={<Users size={22} />} label="Invités" onClick={run(p.onGuests)} />
        <LiveRow icon={<ClipboardList size={22} />} label="Demandes d’invités" onClick={run(p.onGuestRequests)} />
        <LiveRow icon={<Swords size={22} />} label="Match" onClick={run(p.onMatch)} />
      </LiveCard>

      {(p.onProducts || p.onSellerSpace) && (
        <LiveCard>
          {p.onProducts && <LiveRow icon={<ShoppingBag size={22} />} label="Produit épinglé" onClick={run(p.onProducts)} />}
          {p.onSellerSpace && <LiveRow icon={<Store size={22} />} label="Ma boutique" onClick={run(p.onSellerSpace)} />}
        </LiveCard>
      )}

      <LiveCard>
        <LiveRow icon={<Settings size={22} />} label="Paramètres d’administration" onClick={run(p.onAdmin)} />
      </LiveCard>
    </LiveSheet>
  );
}
