"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
import { LIVE_FILTERS } from "@/lib/live/liveSettings";
import { LiveSheet } from "@/components/live/LiveSheetKit";

type Props = {
  open: boolean;
  onClose: () => void;
  filterId: string;
  beauty: number;
  onChange: (filterId: string, beauty: number) => void;
};

/** « Embellir » pendant le live : filtres et lissage appliqués à la caméra publiée. */
export default function LiveBeautySheet({ open, onClose, filterId, beauty, onChange }: Props) {
  const [localBeauty, setLocalBeauty] = useState(beauty);
  useEffect(() => setLocalBeauty(beauty), [beauty, open]);

  return (
    <LiveSheet open={open} onClose={onClose} title="Embellir" label="Embellir" maxHeight="50dvh">
      <p className="mb-2 px-1 text-[12px] font-bold uppercase tracking-wider text-white/45">Filtres</p>
      <div className="mb-5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {LIVE_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            onClick={() => onChange(filter.id, localBeauty)}
            className={cn("shrink-0 rounded-full px-4 py-2.5 text-[13px] font-bold", filterId === filter.id ? "bg-moshi-gradient text-white" : "bg-[#333333] text-white/80")}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <p className="mb-2 px-1 text-[12px] font-bold uppercase tracking-wider text-white/45">Lissage</p>
      <div className="flex items-center gap-3 px-1 pb-4">
        <Sparkles size={20} className="shrink-0 text-moshi-pink" />
        <input
          type="range"
          min={0}
          max={100}
          value={localBeauty}
          aria-label="Intensité du lissage"
          onChange={(event) => setLocalBeauty(Number(event.target.value))}
          onPointerUp={() => onChange(filterId, localBeauty)}
          onTouchEnd={() => onChange(filterId, localBeauty)}
          onKeyUp={() => onChange(filterId, localBeauty)}
          className="h-1.5 min-w-0 flex-1 accent-moshi-purple"
        />
        <span className="w-8 shrink-0 text-right text-sm text-white/60">{localBeauty}</span>
      </div>
    </LiveSheet>
  );
}
