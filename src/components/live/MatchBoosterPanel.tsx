"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, EyeOff, Fist, LockKeyhole, X, Zap } from "lucide-react";

export type MatchBoosterId = "glove" | "mist" | "time";

type Target = "a" | "b";

type MatchBoosterPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  target: Target;
  onTargetChange: (target: Target) => void;
  activeByTarget: Partial<Record<Target, MatchBoosterId>>;
  onActivate: (booster: MatchBoosterId, target: Target) => void;
  names: { a: string; b: string };
};

const BOOSTERS = [
  {
    id: "glove" as const,
    icon: "🥊",
    name: "GANT",
    description: "Double visuellement les points du streamer",
    duration: "20 secondes",
    accent: "from-fuchsia-500 to-violet-600",
  },
  {
    id: "mist" as const,
    icon: "🌫️",
    name: "BRUME",
    description: "Masque temporairement le score adverse",
    duration: "15 secondes",
    accent: "from-violet-500 to-sky-500",
  },
  {
    id: "time" as const,
    icon: "⏱️",
    name: "TEMPS+",
    description: "Aperçu du bonus de temps",
    duration: "+30 secondes",
    accent: "from-emerald-400 to-cyan-500",
  },
];

const COOLDOWN_SECONDS = 60;

export default function MatchBoosterPanel({
  isOpen,
  onClose,
  target,
  onTargetChange,
  activeByTarget,
  onActivate,
  names,
}: MatchBoosterPanelProps) {
  const [now, setNow] = useState(Date.now());
  const [cooldownUntil, setCooldownUntil] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isOpen && !Object.keys(cooldownUntil).length) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, cooldownUntil]);

  const targetBusy = !!activeByTarget[target];
  const targetName = names[target];

  const cooldownFor = (id: MatchBoosterId) =>
    Math.max(0, Math.ceil(((cooldownUntil[`${target}-${id}`] || 0) - now) / 1000));

  const activate = (id: MatchBoosterId) => {
    if (targetBusy || cooldownFor(id) > 0) return;
    setCooldownUntil((current) => ({
      ...current,
      [`${target}-${id}`]: Date.now() + COOLDOWN_SECONDS * 1000,
    }));
    onActivate(id, target);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[75] flex items-end bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <section
        className="w-full rounded-t-[28px] border border-white/10 bg-[#100b1c] px-4 pb-[max(env(safe-area-inset-bottom),18px)] pt-4 shadow-[0_-18px_60px_rgba(0,0,0,.55)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 via-fuchsia-500 to-sky-500"><Zap size={17} /></span>
              <h2 className="text-base font-black text-white">Boosters Match</h2>
            </div>
            <p className="mt-1 text-[10px] text-white/45">Aperçu visuel · activation réelle à connecter</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-full bg-white/10 p-2 text-white"><X size={17} /></button>
        </div>

        <div className="mb-4 flex rounded-full border border-white/10 bg-white/[0.04] p-1">
          {(["a", "b"] as Target[]).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => onTargetChange(side)}
              className={`min-w-0 flex-1 truncate rounded-full px-3 py-2 text-[11px] font-extrabold transition ${target === side ? side === "a" ? "bg-gradient-to-r from-violet-600 to-pink-500 text-white" : "bg-gradient-to-r from-blue-600 to-sky-400 text-white" : "text-white/55"}`}
            >
              {names[side]}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {BOOSTERS.map((booster) => {
            const cooldown = cooldownFor(booster.id);
            const busy = targetBusy || cooldown > 0;
            const active = activeByTarget[target] === booster.id;
            return (
              <button
                key={booster.id}
                type="button"
                disabled={busy}
                onClick={() => activate(booster.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${busy ? "border-white/5 bg-white/[0.025] opacity-45" : "border-white/10 bg-white/[0.055] active:scale-[.99]"}`}
              >
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${booster.accent} text-2xl shadow-lg`}>{booster.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-xs font-black tracking-wide text-white">{booster.name}</span>
                    {active && <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[8px] font-black text-emerald-200">ACTIF</span>}
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-snug text-white/55">{booster.description}</span>
                  <span className="mt-1 flex items-center gap-1 text-[9px] text-white/45"><Clock3 size={10}/>{booster.duration}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-2 py-1 text-[9px] font-extrabold text-amber-100">Prix à définir</span>
                  {cooldown > 0 ? <span className="flex items-center gap-1 text-[9px] text-white/45"><LockKeyhole size={10}/>{cooldown}s</span> : targetBusy ? <span className="text-[9px] text-white/40">Streamer occupé</span> : <span className="text-[9px] font-bold text-white/65">Activer</span>}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-center text-[9px] leading-relaxed text-white/35">Les prix, recharges et débits de coins ne sont pas encore reliés au système de boosters.</p>
      </section>
    </div>
  );
}
