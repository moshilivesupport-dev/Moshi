"use client";

import { useState } from "react";
import { Ban, Check, MessageCircle, Timer, UserX, X } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  MAX_BANNED_WORDS,
  SLOW_MODE_OPTIONS,
  type CommentPermission,
  type LiveSettings,
} from "@/lib/live/liveSettings";

type Props = {
  open: boolean;
  onClose: () => void;
  settings: LiveSettings;
  saving: boolean;
  onChange: (next: LiveSettings) => void;
};

const PERMISSIONS: { id: CommentPermission; label: string; hint: string }[] = [
  { id: "everyone", label: "Tout le monde", hint: "Tous les spectateurs connectés" },
  { id: "followers", label: "Abonnés seulement", hint: "Ceux qui te suivent" },
  { id: "nobody", label: "Personne", hint: "Commentaires désactivés" },
];

const chip = (active: boolean) =>
  cn(
    "rounded-full px-3.5 py-2 text-xs font-bold transition active:scale-95",
    active ? "bg-moshi-gradient text-white" : "bg-white/10 text-white/75"
  );

export default function LiveSettingsSheet({ open, onClose, settings, saving, onChange }: Props) {
  const [word, setWord] = useState("");
  if (!open) return null;

  const addWord = () => {
    const value = word.trim().slice(0, 30);
    if (!value) return;
    const exists = settings.bannedWords.some((w) => w.toLowerCase() === value.toLowerCase());
    if (!exists && settings.bannedWords.length < MAX_BANNED_WORDS) {
      onChange({ ...settings, bannedWords: [...settings.bannedWords, value] });
    }
    setWord("");
  };

  const heading = "mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/45";

  return (
    <div className="absolute inset-0 z-[85] flex items-end bg-black/65" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Réglages du live"
        data-no-heart
        className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),24px)] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold">Réglages du live</h2>
            <p className="text-[11px] text-white/50">{saving ? "Enregistrement…" : "Appliqués en direct à tous les spectateurs"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
            <X size={17} />
          </button>
        </div>

        <div className="space-y-6">
          <div>
            <div className={heading}><MessageCircle size={13} /> Qui peut commenter</div>
            <div className="space-y-2">
              {PERMISSIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChange({ ...settings, commentPermission: item.id })}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl border p-3 text-left",
                    settings.commentPermission === item.id ? "border-moshi-pink/60 bg-moshi-pink/10" : "border-white/10 bg-white/[0.05]"
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{item.label}</span>
                    <span className="block text-[11px] text-white/50">{item.hint}</span>
                  </span>
                  {settings.commentPermission === item.id && <Check size={18} className="text-moshi-pink" />}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={heading}><Timer size={13} /> Mode lent</div>
            <div className="flex flex-wrap gap-2">
              {SLOW_MODE_OPTIONS.map((seconds) => (
                <button key={seconds} type="button" onClick={() => onChange({ ...settings, slowModeSeconds: seconds })} className={chip(settings.slowModeSeconds === seconds)}>
                  {seconds === 0 ? "Désactivé" : `${seconds} s`}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-white/45">Chaque spectateur doit attendre ce délai entre deux commentaires. Toi et tes modérateurs n’êtes pas concernés.</p>
          </div>

          <div>
            <div className={heading}><Ban size={13} /> Mots interdits ({settings.bannedWords.length}/{MAX_BANNED_WORDS})</div>
            <div className="flex gap-2">
              <input
                value={word}
                onChange={(event) => setWord(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") addWord(); }}
                maxLength={30}
                placeholder="Ajouter un mot ou une expression"
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.06] px-3 text-sm text-white outline-none placeholder:text-white/40"
              />
              <button type="button" onClick={addWord} disabled={!word.trim()} className="rounded-xl bg-gradient-to-r from-moshi-pink to-moshi-purple px-4 text-xs font-extrabold disabled:opacity-40">
                Ajouter
              </button>
            </div>
            {settings.bannedWords.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {settings.bannedWords.map((item) => (
                  <span key={item} className="flex items-center gap-1.5 rounded-full bg-white/10 py-1.5 pl-3 pr-2 text-xs">
                    {item}
                    <button type="button" aria-label={`Retirer ${item}`} onClick={() => onChange({ ...settings, bannedWords: settings.bannedWords.filter((w) => w !== item) })} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10">
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-white/45">Les commentaires qui contiennent un de ces mots sont refusés (accents et majuscules ignorés).</p>
          </div>

          <div>
            <div className={heading}><UserX size={13} /> Spectateurs coupés ({settings.muted.length})</div>
            {settings.muted.length === 0 ? (
              <p className="text-[11px] text-white/45">Personne. Coupe un spectateur depuis un commentaire ou la liste des spectateurs.</p>
            ) : (
              <div className="space-y-2">
                {settings.muted.map((user) => (
                  <div key={user.id} className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{user.name}</span>
                    <button type="button" onClick={() => onChange({ ...settings, muted: settings.muted.filter((u) => u.id !== user.id) })} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold">
                      Rétablir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className={heading}><Ban size={13} /> Spectateurs bloqués ({settings.blocked.length})</div>
            {settings.blocked.length === 0 ? (
              <p className="text-[11px] text-white/45">Personne. Un spectateur bloqué est sorti du live et ne peut pas revenir.</p>
            ) : (
              <div className="space-y-2">
                {settings.blocked.map((user) => (
                  <div key={user.id} className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{user.name}</span>
                    <button type="button" onClick={() => onChange({ ...settings, blocked: settings.blocked.filter((u) => u.id !== user.id) })} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold">
                      Débloquer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
