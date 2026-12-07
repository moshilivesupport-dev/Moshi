"use client";

import { useState } from "react";
import { BarChart3, ChevronDown, ChevronUp, X } from "lucide-react";

import { cn } from "@/lib/utils";
import type { LivePoll } from "@/lib/live/liveSettings";

type Props = {
  poll: LivePoll;
  counts: Record<string, number>;
  myVote: string | null;
  canVote: boolean;
  isHost: boolean;
  onVote: (optionId: string) => void;
  onClosePoll: () => void;
  onRemovePoll: () => void;
};

/** Sondage affiché sur le live : les spectateurs votent, tout le monde voit les résultats. */
export default function LivePollCard({ poll, counts, myVote, canVote, isHost, onVote, onClosePoll, onRemovePoll }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const total = poll.options.reduce((sum, option) => sum + (counts[option.id] || 0), 0);
  const open = poll.status === "open";
  const showResults = !open || !!myVote || isHost;

  return (
    <div data-no-heart className="pointer-events-auto absolute left-3 top-[96px] z-40 w-[min(78%,320px)] rounded-2xl bg-black/70 p-3 text-white backdrop-blur-xl">
      <div className="flex items-center gap-2">
        <BarChart3 size={15} className="shrink-0 text-moshi-pink" />
        <p className="min-w-0 flex-1 truncate text-[12px] font-extrabold">{poll.question}</p>
        <button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Déplier le sondage" : "Replier le sondage"} className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10">
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="mt-2.5 space-y-1.5">
            {poll.options.map((option) => {
              const count = counts[option.id] || 0;
              const percent = total > 0 ? Math.round((count / total) * 100) : 0;
              const mine = myVote === option.id;
              const clickable = open && canVote && !myVote;

              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={!clickable}
                  onClick={() => onVote(option.id)}
                  className={cn(
                    "relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left text-[12px] font-semibold",
                    mine ? "border-moshi-pink/70" : "border-white/15",
                    clickable ? "active:scale-[0.99]" : "cursor-default"
                  )}
                >
                  {showResults && (
                    <span className="absolute inset-y-0 left-0 bg-gradient-to-r from-moshi-pink/55 to-moshi-purple/55" style={{ width: `${percent}%` }} />
                  )}
                  <span className="relative min-w-0 truncate">{option.text}{mine ? " ✓" : ""}</span>
                  {showResults && <span className="relative shrink-0 text-[11px] font-extrabold">{percent}%</span>}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] text-white/60">
            <span>
              {total.toLocaleString("fr-FR")} vote{total > 1 ? "s" : ""} · {open ? "en cours" : "terminé"}
            </span>
            {isHost && (
              <span className="flex items-center gap-2">
                {open && (
                  <button type="button" onClick={onClosePoll} className="rounded-full bg-white/15 px-2.5 py-1 font-bold text-white">
                    Terminer
                  </button>
                )}
                <button type="button" onClick={onRemovePoll} aria-label="Retirer le sondage" className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-white">
                  <X size={11} />
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
