"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, Sparkles, CheckCircle2, XCircle, AlertCircle, UserRound, ExternalLink } from "lucide-react";

type RequestRow = {
  id: string; user_id: string; status: "pending" | "approved" | "rejected";
  stage_name: string; genre: string; description: string; portfolio_urls: string[];
  created_at: string; admin_note: string | null;
  applicant: { username?: string | null; full_name?: string | null; avatar_url?: string | null } | null;
};

export default function AdminArtistRequestsPage() {
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [filter, setFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [notes, setNotes] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/artist-requests", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chargement impossible.");
      setRows(data.requests || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de chargement."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function review(row: RequestRow, decision: "approved" | "rejected") {
    if (!window.confirm(decision === "approved" ? "Valider cette candidature Artiste ?" : "Refuser cette candidature Artiste ?")) return;
    setBusy(row.id); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/artist-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: row.id, decision, adminNote: notes[row.id] || "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Décision impossible.");
      setMessage(data.message || "Décision enregistrée.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur de traitement."); }
    finally { setBusy(null); }
  }

  const visible = rows.filter(row => filter === "all" || row.status === filter);
  return (
    <main className="min-h-[100dvh] bg-[#080b12] px-4 py-7 text-white">
      <div className="mx-auto max-w-4xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <div><Link href="/admin" className="mb-3 inline-flex items-center gap-2 text-sm text-white/55"><ArrowLeft size={16}/> Administration</Link><div className="flex items-center gap-3"><span className="rounded-xl bg-pink-500/10 p-3 text-pink-300"><Sparkles size={23}/></span><div><h1 className="text-2xl font-black">Candidatures Artiste</h1><p className="text-sm text-white/50">Vérifier les parcours, créations et portfolios.</p></div></div></div>
          <button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm"><RefreshCw size={16} className={loading?"animate-spin":""}/>Actualiser</button>
        </header>
        <div className="mb-5 grid grid-cols-3 gap-3"><div className="rounded-xl bg-white/[.05] p-4"><p className="text-xs text-white/50">En attente</p><p className="mt-1 text-2xl font-black text-amber-300">{rows.filter(r=>r.status==="pending").length}</p></div><div className="rounded-xl bg-white/[.05] p-4"><p className="text-xs text-white/50">Approuvées</p><p className="mt-1 text-2xl font-black text-emerald-300">{rows.filter(r=>r.status==="approved").length}</p></div><div className="rounded-xl bg-white/[.05] p-4"><p className="text-xs text-white/50">Refusées</p><p className="mt-1 text-2xl font-black text-rose-300">{rows.filter(r=>r.status==="rejected").length}</p></div></div>
        <div className="mb-5 flex flex-wrap gap-2">{(["pending","approved","rejected","all"] as const).map(value=><button key={value} onClick={()=>setFilter(value)} className={filter===value?"rounded-full bg-gradient-to-r from-pink-500 via-violet-500 to-sky-500 px-4 py-2 text-xs font-bold":"rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs"}>{value==="pending"?"En attente":value==="approved"?"Approuvées":value==="rejected"?"Refusées":"Toutes"}</button>)}</div>
        {message && <p role="status" className="mb-4 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">{message}</p>}
        {error && <p role="alert" className="mb-4 flex gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle size={17}/>{error}</p>}
        {loading ? <p className="py-16 text-center text-white/50">Chargement des dossiers…</p> : visible.length===0 ? <div className="rounded-2xl border border-white/10 bg-white/[.04] py-16 text-center"><Sparkles className="mx-auto mb-3 text-white/30" size={30}/><p className="font-semibold">Aucune candidature dans cette catégorie</p></div> : <div className="space-y-4">{visible.map(row=><article key={row.id} className="rounded-2xl border border-white/10 bg-[#111722] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-3">{row.applicant?.avatar_url?<img src={row.applicant.avatar_url} alt="" className="h-11 w-11 rounded-full object-cover"/>:<span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10"><UserRound/></span>}<div><h2 className="font-extrabold">{row.stage_name}</h2><p className="text-xs text-white/50">{row.applicant?.full_name || row.applicant?.username || row.user_id}</p><p className="text-xs text-pink-300">{row.genre}</p></div></div><span className="rounded-full bg-white/10 px-3 py-1 text-xs">{row.status==="pending"?"En attente":row.status==="approved"?"Approuvée":"Refusée"}</span></div>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-white/75">{row.description}</p>
          {row.portfolio_urls?.length>0 && <div className="mt-4 flex flex-wrap gap-2">{row.portfolio_urls.map(url=><a key={url} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-xs text-sky-300"><ExternalLink size={13}/>Portfolio</a>)}</div>}
          <textarea value={notes[row.id]||""} onChange={e=>setNotes(v=>({...v,[row.id]:e.target.value}))} maxLength={1000} rows={2} placeholder="Note administrative (facultative)" className="mt-4 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm outline-none"/>
          {row.status==="pending" && <div className="mt-4 flex gap-2"><button disabled={busy===row.id} onClick={()=>void review(row,"approved")} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-3 text-sm font-bold text-emerald-300"><CheckCircle2 size={17}/>Approuver</button><button disabled={busy===row.id} onClick={()=>void review(row,"rejected")} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500/15 px-3 py-3 text-sm font-bold text-rose-300"><XCircle size={17}/>Refuser</button></div>}
        </article>)}</div>}
      </div>
    </main>
  );
}
