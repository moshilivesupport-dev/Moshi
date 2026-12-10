"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { cn } from "@/lib/utils";

/** Feuille du bas façon TikTok LIVE : fond #1F1F1F, coins arrondis, titre centré. */
export function LiveSheet({
  open,
  onClose,
  title,
  onBack,
  children,
  label,
  maxHeight = "65dvh",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  onBack?: () => void;
  children: ReactNode;
  label: string;
  maxHeight?: string;
}) {
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-[85] flex items-end bg-black/45" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-no-heart
        style={{ maxHeight }}
        className="flex w-full flex-col overflow-hidden rounded-t-[28px] bg-[#1F1F1F] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        {title && (
          <div className="relative flex h-14 shrink-0 items-center justify-center px-12">
            {onBack && (
              <button type="button" onClick={onBack} aria-label="Retour" className="absolute left-3 flex h-9 w-9 items-center justify-center rounded-full active:bg-white/10">
                <ChevronLeft size={22} />
              </button>
            )}
            <h2 className="truncate text-[17px] font-extrabold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Fermer" className="absolute right-3 flex h-9 w-9 items-center justify-center rounded-full active:bg-white/10">
              <X size={20} />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-1">{children}</div>
      </section>
    </div>
  );
}

/** Groupe de lignes sur fond #2B2B2B. */
export function LiveCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mb-3 overflow-hidden rounded-2xl bg-[#2B2B2B]", className)}>{children}</div>;
}

export function LiveRow({
  icon,
  label,
  hint,
  value,
  onClick,
  chevron = true,
  right,
}: {
  icon?: ReactNode;
  label: string;
  hint?: string;
  value?: string;
  onClick?: () => void;
  chevron?: boolean;
  right?: ReactNode;
}) {
  const content = (
    <>
      {icon && <span className="flex h-5 w-5 shrink-0 items-center justify-center text-white">{icon}</span>}
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[14px] font-bold leading-snug">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-snug text-white/50">{hint}</span>}
      </span>
      {value && <span className="shrink-0 text-[14px] text-white/50">{value}</span>}
      {right}
      {chevron && onClick && <ChevronRight size={18} className="shrink-0 text-white/45" />}
    </>
  );
  const cls = "flex w-full items-center gap-2.5 px-3 py-2.5";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "active:bg-white/[0.06]")}>{content}</button>
  ) : (
    <div className={cls}>{content}</div>
  );
}

/** Interrupteur aux couleurs Moshi. */
export function LiveToggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-8 w-[52px] shrink-0 rounded-full transition", checked ? "bg-moshi-gradient" : "bg-white/20")}
    >
      <span className={cn("absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all", checked ? "left-[24px]" : "left-1")} />
    </button>
  );
}

/** Bouton rond avec libellé (rangée d'outils des feuilles). */
export function LiveRoundTool({ icon, label, onClick, disabled }: { icon: ReactNode; label?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className="flex min-w-0 flex-col items-center gap-1.5 disabled:opacity-40">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#333333] text-white active:scale-95">{icon}</span>
      {label && <span className="text-center text-[11px] font-semibold leading-tight text-white/90">{label}</span>}
    </button>
  );
}
