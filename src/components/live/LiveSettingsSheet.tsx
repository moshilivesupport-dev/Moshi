"use client";

import { useEffect, useState } from "react";
import { Ban, MessageCircle, MicOff, UserCog, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { MAX_BANNED_WORDS, SLOW_MODE_OPTIONS, type CommentPermission, type LiveSettings } from "@/lib/live/liveSettings";
import { LiveCard, LiveRow, LiveSheet } from "@/components/live/LiveSheetKit";

type Props = {
  open: boolean;
  onClose: () => void;
  settings: LiveSettings;
  saving: boolean;
  onChange: (next: LiveSettings) => void;
  onOpenModerators: () => void;
};

type View = "menu" | "muted" | "blocked" | "comments";

const PERMISSIONS: { id: CommentPermission; label: string; hint: string }[] = [
  { id: "everyone", label: "Tout le monde", hint: "Tous les spectateurs connectés" },
  { id: "followers", label: "Abonnés seulement", hint: "Ceux qui te suivent" },
  { id: "nobody", label: "Personne", hint: "Commentaires désactivés" },
];

const chip = (active: boolean) =>
  cn("rounded-full px-4 py-2.5 text-[13px] font-bold transition active:scale-95", active ? "bg-moshi-gradient text-white" : "bg-[#333333] text-white/80");

/** « Paramètres d'administration » : menu en lignes, puis sous-pages (sourdine, bloqués, sécurité des commentaires). */
export default function LiveSettingsSheet({ open, onClose, settings, saving, onChange, onOpenModerators }: Props) {
  const [view, setView] = useState<View>("menu");
  const [word, setWord] = useState("");

  useEffect(() => {
    if (open) setView("menu");
  }, [open]);

  const addWord = () => {
    const value = word.trim().slice(0, 30);
    if (!value) return;
    const exists = settings.bannedWords.some((w) => w.toLowerCase() === value.toLowerCase());
    if (!exists && settings.bannedWords.length < MAX_BANNED_WORDS) {
      onChange({ ...settings, bannedWords: [...settings.bannedWords, value] });
    }
    setWord("");
  };

  const titles: Record<View, string> = {
    menu: "Paramètres d’administration",
    muted: "Comptes mis en sourdine",
    blocked: "Comptes bloqués",
    comments: "Sécurité des commentaires",
  };

  const userList = (kind: "muted" | "blocked") => {
    const list = settings[kind];
    return list.length === 0 ? (
      <p className="px-3 py-10 text-center text-[14px] text-white/50">
        {kind === "muted"
          ? "Aucun compte en sourdine. Coupe un spectateur depuis un commentaire ou la liste des spectateurs."
          : "Aucun compte bloqué. Un spectateur bloqué est retiré du live et ne peut pas revenir."}
      </p>
    ) : (
      <LiveCard>
        {list.map((user) => (
          <div key={user.id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{user.name}</span>
            <button
              type="button"
              onClick={() => onChange({ ...settings, [kind]: list.filter((u) => u.id !== user.id) })}
              className="rounded-full bg-[#3A3A3A] px-4 py-2 text-[13px] font-bold active:scale-95"
            >
              {kind === "muted" ? "Rétablir" : "Débloquer"}
            </button>
          </div>
        ))}
      </LiveCard>
    );
  };

  return (
    <LiveSheet open={open} onClose={onClose} title={titles[view]} onBack={view === "menu" ? undefined : () => setView("menu")} label="Paramètres d’administration">
      {view === "menu" && (
        <>
          <LiveCard>
            <LiveRow icon={<MicOff size={22} />} label="Comptes mis en sourdine" value={settings.muted.length ? String(settings.muted.length) : undefined} onClick={() => setView("muted")} />
            <LiveRow icon={<Ban size={22} />} label="Comptes bloqués" value={settings.blocked.length ? String(settings.blocked.length) : undefined} onClick={() => setView("blocked")} />
            <LiveRow icon={<MessageCircle size={22} />} label="Sécurité des commentaires" onClick={() => setView("comments")} />
            <LiveRow icon={<UserCog size={22} />} label="Modérateurs" onClick={() => { onClose(); onOpenModerators(); }} />
          </LiveCard>
          {saving && <p className="text-center text-[12px] text-white/45">Enregistrement…</p>}
        </>
      )}

      {view === "muted" && userList("muted")}
      {view === "blocked" && userList("blocked")}

      {view === "comments" && (
        <div className="space-y-5 px-1 pt-2">
          <div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Qui peut commenter</p>
            <LiveCard>
              {PERMISSIONS.map((item) => (
                <button key={item.id} type="button" onClick={() => onChange({ ...settings, commentPermission: item.id })} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/[0.06]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold">{item.label}</span>
                    <span className="block text-[12.5px] text-white/50">{item.hint}</span>
                  </span>
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border-2", settings.commentPermission === item.id ? "border-moshi-pink" : "border-white/30")}>
                    {settings.commentPermission === item.id && <span className="h-2.5 w-2.5 rounded-full bg-moshi-gradient" />}
                  </span>
                </button>
              ))}
            </LiveCard>
          </div>

          <div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">Mode lent</p>
            <div className="flex flex-wrap gap-2">
              {SLOW_MODE_OPTIONS.map((seconds) => (
                <button key={seconds} type="button" onClick={() => onChange({ ...settings, slowModeSeconds: seconds })} className={chip(settings.slowModeSeconds === seconds)}>
                  {seconds === 0 ? "Désactivé" : `${seconds} s`}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[12.5px] text-white/45">Chaque spectateur attend ce délai entre deux commentaires. Toi et tes modérateurs n’êtes pas concernés.</p>
          </div>

          <div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-white/45">
              Mots interdits ({settings.bannedWords.length}/{MAX_BANNED_WORDS})
            </p>
            <div className="flex gap-2">
              <input
                value={word}
                onChange={(event) => setWord(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") addWord(); }}
                maxLength={30}
                placeholder="Ajouter un mot ou une expression"
                className="h-11 min-w-0 flex-1 rounded-xl bg-[#2B2B2B] px-3.5 text-[14px] text-white outline-none placeholder:text-white/40"
              />
              <button type="button" onClick={addWord} disabled={!word.trim()} className="rounded-xl bg-moshi-gradient px-4 text-[13px] font-extrabold disabled:opacity-40">Ajouter</button>
            </div>
            {settings.bannedWords.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {settings.bannedWords.map((item) => (
                  <span key={item} className="flex items-center gap-1.5 rounded-full bg-[#333333] py-1.5 pl-3.5 pr-2 text-[13px]">
                    {item}
                    <button type="button" aria-label={`Retirer ${item}`} onClick={() => onChange({ ...settings, bannedWords: settings.bannedWords.filter((w) => w !== item) })} className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10">
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="mt-2 text-[12.5px] text-white/45">Les commentaires qui contiennent un de ces mots sont refusés (accents et majuscules ignorés).</p>
          </div>
        </div>
      )}
    </LiveSheet>
  );
}
