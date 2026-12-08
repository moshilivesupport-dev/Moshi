"use client";

import { Camera, CameraOff, ClipboardList, Eye, Gift, HelpCircle, MessageCircle, Mic, MicOff, Music, Settings, Share2, ShoppingBag, Store, Swords, SwitchCamera, UserPlus, Users } from "lucide-react";

import { LiveCard, LiveRoundTool, LiveRow, LiveSheet } from "@/components/live/LiveSheetKit";

type Props = {
  open: boolean;
  onClose: () => void;
  micEnabled: boolean;
  cameraEnabled: boolean;
  mediaReady: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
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
      <div className="grid grid-cols-4 gap-2 px-1 pb-4 pt-4">
        <LiveRoundTool icon={<SwitchCamera size={26} />} label="Retourner" disabled={!p.mediaReady} onClick={p.onFlip} />
        <LiveRoundTool icon={p.micEnabled ? <Mic size={26} /> : <MicOff size={26} />} label={p.micEnabled ? "Micro" : "Micro coupé"} disabled={!p.mediaReady} onClick={p.onToggleMic} />
        <LiveRoundTool icon={p.cameraEnabled ? <Camera size={26} /> : <CameraOff size={26} />} label={p.cameraEnabled ? "Caméra" : "Caméra coupée"} disabled={!p.mediaReady} onClick={p.onToggleCamera} />
        <LiveRoundTool icon={<Music size={26} />} label="Sons" onClick={run(p.onSound)} />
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
