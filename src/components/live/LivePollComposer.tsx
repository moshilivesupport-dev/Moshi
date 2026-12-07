"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import type { LivePoll } from "@/lib/live/liveSettings";

type Props = {
  open: boolean;
  onClose: () => void;
  hasActivePoll: boolean;
  onLaunch: (poll: LivePoll) => void;
};

const field = "h-11 w-full rounded-xl border border-white/10 bg-white/[0.06] px-3 text-sm text-white outline-none placeholder:text-white/40";

/** Création d'un sondage par l'hôte (question + 2 à 4 choix). */
export default function LivePollComposer({ open, onClose, hasActivePoll, onLaunch }: Props) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);

  if (!open) return null;

  const cleaned = options.map((option) => option.trim()).filter(Boolean);
  const valid = question.trim().length > 0 && cleaned.length >= 2;

  const launch = () => {
    if (!valid) return;
    onLaunch({
      id: crypto.randomUUID(),
      question: question.trim().slice(0, 120),
      options: cleaned.map((text) => ({ id: crypto.randomUUID().slice(0, 8), text: text.slice(0, 60) })),
      status: "open",
    });
    setQuestion("");
    setOptions(["", ""]);
  };

  return (
    <div className="absolute inset-0 z-[85] flex items-end bg-black/65" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Nouveau sondage"
        data-no-heart
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),24px)] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">Nouveau sondage</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
            <X size={17} />
          </button>
        </div>

        {hasActivePoll && (
          <p className="mb-3 rounded-xl bg-amber-400/10 p-3 text-[11px] text-amber-200">Un sondage est déjà affiché. En lancer un nouveau le remplace.</p>
        )}

        <label className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">Question</label>
        <input value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={120} placeholder="Ex. Quelle chanson ensuite ?" className={field} />

        <label className="mb-1.5 mt-4 block text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45">Choix (2 à 4)</label>
        <div className="space-y-2">
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                value={option}
                onChange={(event) => setOptions((previous) => previous.map((item, i) => (i === index ? event.target.value : item)))}
                maxLength={60}
                placeholder={`Choix ${index + 1}`}
                className={field}
              />
              {options.length > 2 && (
                <button type="button" aria-label="Retirer ce choix" onClick={() => setOptions((previous) => previous.filter((_, i) => i !== index))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
        </div>

        {options.length < 4 && (
          <button type="button" onClick={() => setOptions((previous) => [...previous, ""])} className="mt-3 flex items-center gap-1.5 text-xs font-bold text-moshi-pink">
            <Plus size={14} /> Ajouter un choix
          </button>
        )}

        <button
          type="button"
          disabled={!valid}
          onClick={launch}
          className="mt-5 w-full rounded-full bg-moshi-gradient py-3.5 text-sm font-extrabold text-white disabled:opacity-40"
        >
          Lancer le sondage
        </button>
      </section>
    </div>
  );
}
