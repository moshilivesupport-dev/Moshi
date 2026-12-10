"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, X } from "lucide-react";

type Reason = "spam" | "harassment" | "hate" | "nudity" | "violence" | "scam" | "copyright" | "other";
type Target = { type: "live" | "chat_message" | "user"; id: string; liveId?: string; reportedUserId?: string; label: string; details?: string };
const reasons: { value: Reason; label: string; hint: string }[] = [
  { value: "spam", label: "Spam ou arnaque", hint: "Publicité répétée, fraude ou liens trompeurs" },
  { value: "harassment", label: "Harcèlement", hint: "Intimidation, menaces ou comportements ciblés" },
  { value: "hate", label: "Haine ou discrimination", hint: "Insultes ou attaques discriminatoires" },
  { value: "nudity", label: "Nudité ou contenu sexuel", hint: "Contenu sexuel ou exposition inappropriée" },
  { value: "violence", label: "Violence ou contenu dangereux", hint: "Violence, menace ou mise en danger" },
  { value: "scam", label: "Fraude ou usurpation", hint: "Faux compte ou escroquerie" },
  { value: "copyright", label: "Droits d’auteur", hint: "Contenu utilisé sans autorisation" },
  { value: "other", label: "Autre motif", hint: "Un problème qui ne figure pas dans la liste" },
];

export default function LiveReportDialog({ target, onClose, onSubmitted }: { target: Target; onClose: () => void; onSubmitted: () => void }) {
  const [reason, setReason] = useState<Reason>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const submit = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        target_type: target.type, target_id: target.id, live_id: target.liveId || null,
        reported_user_id: target.reportedUserId || null, reason,
        details: [target.label, target.details, details.trim()].filter(Boolean).join("\n\n").slice(0, 2000),
      }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Impossible d’envoyer le signalement.");
      setSuccess(true); window.setTimeout(onSubmitted, 1100);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Une erreur est survenue."); }
    finally { setBusy(false); }
  };
  return (
    <div className="absolute inset-0 z-[130] flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="live-report-title" className="max-h-[78dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#111116] p-4 pb-[max(env(safe-area-inset-bottom),16px)] text-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <header className="mb-3 flex items-center justify-between"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-moshi-pink">Sécurité Moshi</p><h2 id="live-report-title" className="mt-1 text-base font-extrabold">Signaler {target.type === "live" ? "ce live" : target.type === "user" ? "cet utilisateur" : "ce commentaire"}</h2></div><button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X size={17}/></button></header>
        {success ? <div className="py-8 text-center"><CheckCircle2 className="mx-auto mb-3 text-emerald-400" size={34}/><p className="text-sm font-bold">Signalement envoyé</p><p className="mt-1 text-xs text-white/55">Merci. L’équipe Moshi va l’examiner.</p></div> : <>
          <p className="mb-3 text-xs text-white/55">Choisis le motif qui correspond le mieux à la situation.</p>
          <div className="space-y-1.5">{reasons.map((item) => <label key={item.value} className={"flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 " + (reason === item.value ? "border-moshi-pink/60 bg-moshi-pink/10" : "border-white/10 bg-white/[0.035]")}><input type="radio" name="report-reason" value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} className="mt-0.5 accent-pink-500"/><span className="min-w-0"><span className="block text-xs font-bold">{item.label}</span><span className="mt-0.5 block text-[10px] text-white/45">{item.hint}</span></span></label>)}</div>
          <label className="mt-3 block"><span className="mb-1.5 block text-xs font-semibold text-white/75">Précisions (facultatif)</span><textarea value={details} onChange={(event) => setDetails(event.target.value.slice(0, 500))} rows={2} placeholder="Ajoute un détail utile à l’équipe…" className="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/30 focus:border-moshi-pink/60"/></label>
          {error && <p role="alert" className="mt-2 flex items-center gap-2 text-xs text-rose-300"><AlertTriangle size={14}/>{error}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-3 text-xs font-bold text-white/75 disabled:opacity-50">Annuler</button><button type="button" disabled={busy} onClick={() => void submit()} className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-moshi-pink to-moshi-purple px-3 py-3 text-xs font-extrabold text-white disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin"/>}{busy ? "Envoi…" : "Envoyer le signalement"}</button></div>
        </>}
      </section>
    </div>
  );
}
