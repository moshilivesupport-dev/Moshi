"use client";

import { BarChart3, HelpCircle, Music, Share2, Sparkles, Users } from "lucide-react";

import { LiveSheet } from "@/components/live/LiveSheetKit";

type Props = {
  open: boolean;
  onClose: () => void;
  onPoll: () => void;
  onQuestions: () => void;
  onSound: () => void;
  onGuests: () => void;
  onBeauty: () => void;
  onShare: () => void;
};

/** Feuille « Interagir » : grille de 4 colonnes, icônes fines et libellés dessous. */
export default function LiveInteractSheet({ open, onClose, onPoll, onQuestions, onSound, onGuests, onBeauty, onShare }: Props) {
  const items = [
    { icon: BarChart3, label: "Sondage", fn: onPoll },
    { icon: HelpCircle, label: "Questions des spectateurs", fn: onQuestions },
    { icon: Users, label: "Multi-invité", fn: onGuests },
    { icon: Music, label: "Sons du live", fn: onSound },
    { icon: Sparkles, label: "Embellir", fn: onBeauty },
    { icon: Share2, label: "Partager", fn: onShare },
  ];
  return (
    <LiveSheet open={open} onClose={onClose} title="Interagir" label="Interagir" maxHeight="60dvh">
      <div className="grid grid-cols-4 gap-x-2 gap-y-4 px-1 pb-3 pt-3">
        {items.map(({ icon: Icon, label, fn }) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              onClose();
              fn();
            }}
            className="flex flex-col items-center gap-1.5 active:scale-95"
          >
            <Icon size={26} strokeWidth={1.6} className="text-white" />
            <span className="line-clamp-2 px-0.5 text-center text-[11px] font-semibold leading-tight text-white/90">{label}</span>
          </button>
        ))}
      </div>
    </LiveSheet>
  );
}
