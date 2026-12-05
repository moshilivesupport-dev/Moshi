"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, RefreshCw, Store, Clock, CheckCircle2, XCircle,
  AlertCircle, MapPin, Package, Image as ImageIcon, ShieldCheck, UserRound
} from "lucide-react";

type SellerRequest = {
  id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  admin_note: string | null;
  shop_name: string | null;
  business_description: string | null;
  country: string | null;
  city: string | null;
  category: string | null;
  products_description: string | null;
  product_source: string | null;
  sample_product_images: string[];
  legal_compliance_confirmed: boolean;
  applicant: {
    username?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
    phone?: string | null;
    email?: string | null;
    country?: string | null;
    city?: string | null;
    seller_status?: string | null;
  };
};

export default function AdminSellerRequestsPage() {
  const [requests, setRequests] = useState<SellerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("pending");

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/seller-requests", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Impossible de charger les candidatures.");
      setRequests(result.requests ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRequests(); }, [loadRequests]);

  async function review(request: SellerRequest, decision: "approved" | "rejected") {
    const confirmation = decision === "approved"
      ? `Approuver la boutique « ${request.shop_name || "sans nom"} » et activer ce compte comme vendeur ?`
      : `Refuser la candidature « ${request.shop_name || "sans nom"} » ? Le compte restera acheteur.`;
    if (!window.confirm(confirmation)) return;

    setProcessingId(request.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/seller-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: request.id, decision, adminNote: notes[request.id] || "" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "La décision n'a pas pu être enregistrée.");
      setMessage(result.message || "Décision enregistrée.");
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setProcessingId(null);
    }
  }

  async function moderateSeller(request: SellerRequest, action: "suspend" | "reactivate") {
    const reason = (notes[request.id] || "").trim();
    if (action === "suspend" && (reason.length < 5 || reason.length > 1000)) {
      setError("Indique un motif de suspension de 5 à 1000 caractères.");
      return;
    }
    const confirmation = action === "suspend"
      ? `Suspendre ${request.shop_name || "ce vendeur"} et bloquer ses produits actuellement publiés ?`
      : `Réactiver ${request.shop_name || "ce vendeur"} et restaurer ses produits précédemment publiés ?`;
    if (!window.confirm(confirmation)) return;

    setProcessingId(request.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/seller-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: request.user_id, action, reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Impossible de modifier le statut du vendeur.");
      setMessage(result.message || "Statut vendeur mis à jour.");
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setProcessingId(null);
    }
  }

  const visible = requests.filter((request) => filter === "all" || request.status === filter);
  const pendingCount = requests.filter((request) => request.status === "pending").length;

  return (
    <main className="min-h-screen bg-[#080b12] text-white">
      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/admin" className="mb-3 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white">
              <ArrowLeft size={16} /> Administration
            </Link>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-purple-500/10 p-3 text-purple-300"><Store size={23} /></div>
              <div>
                <h1 className="text-2xl font-bold sm:text-3xl">Demandes de vendeurs</h1>
                <p className="mt-1 text-sm text-gray-400">Vérifie l'activité, les produits et leur conformité avant activation.</p>
              </div>
            </div>
          </div>
          <button onClick={() => void loadRequests()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm hover:bg-white/10 disabled:opacity-50">
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Actualiser
          </button>
        </header>

        <section className="mb-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-[#111722] p-4">
            <p className="text-xs text-gray-400">En attente</p>
            <p className="mt-1 text-3xl font-bold text-amber-300">{pendingCount}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#111722] p-4">
            <p className="text-xs text-gray-400">Approuvées</p>
            <p className="mt-1 text-3xl font-bold text-emerald-300">{requests.filter(x => x.status === "approved").length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#111722] p-4">
            <p className="text-xs text-gray-400">Refusées</p>
            <p className="mt-1 text-3xl font-bold text-red-300">{requests.filter(x => x.status === "rejected").length}</p>
          </div>
        </section>

        <div className="mb-5 flex flex-wrap gap-2">
          {(["pending", "approved", "rejected", "all"] as const).map((value) => (
            <button key={value} onClick={() => setFilter(value)} className={`rounded-full px-4 py-2 text-xs font-semibold transition ${filter === value ? "bg-gradient-to-r from-pink-500 via-purple-500 to-blue-500 text-white" : "border border-white/10 bg-white/5 text-gray-300"}`}>
              {value === "pending" ? "En attente" : value === "approved" ? "Approuvées" : value === "rejected" ? "Refusées" : "Toutes"}
            </button>
          ))}
        </div>

        {message && <div role="status" className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300"><CheckCircle2 size={18} />{message}</div>}
        {error && <div role="alert" className="mb-5 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300"><AlertCircle size={18} />{error}</div>}

        {loading ? (
          <div className="py-20 text-center text-gray-400"><RefreshCw className="mx-auto mb-3 animate-spin" />Chargement des candidatures…</div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#111722] px-5 py-16 text-center">
            <Store size={36} className="mx-auto mb-4 text-gray-500" />
            <h2 className="font-semibold">Aucune candidature dans cette catégorie</h2>
            <p className="mt-2 text-sm text-gray-400">Les nouvelles demandes apparaîtront ici.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {visible.map((request) => (
              <article key={request.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#111722]">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 p-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/5">
                      {request.applicant.avatar_url ? <img src={request.applicant.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound size={20} className="text-gray-400" />}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold">{request.shop_name || "Boutique sans nom"}</h2>
                      <p className="truncate text-xs text-gray-400">{request.applicant.full_name || request.applicant.username || request.user_id}</p>
                      <p className="mt-1 text-xs text-gray-500">{request.applicant.email || "E-mail non disponible"} · {request.applicant.phone || "Téléphone non renseigné"}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${request.status === "pending" ? "bg-amber-500/10 text-amber-300" : request.status === "approved" ? "bg-emerald-500/10 text-emerald-300" : "bg-red-500/10 text-red-300"}`}>
                    {request.status === "pending" ? "En attente" : request.status === "approved" ? "Approuvée" : "Refusée"}
                  </span>
                </div>

                <div className="grid gap-5 p-5 md:grid-cols-2">
                  <section className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300">Activité de la boutique</h3>
                    <div className="rounded-xl bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Catégorie</p><p className="mt-1 text-sm font-semibold">{request.category || "Non renseignée"}</p>
                    </div>
                    <div className="rounded-xl bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Description</p><p className="mt-1 whitespace-pre-wrap text-sm text-gray-200">{request.business_description || "Non renseignée"}</p>
                    </div>
                    <div className="rounded-xl bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Localisation</p><p className="mt-1 flex items-center gap-2 text-sm"><MapPin size={15} className="text-purple-300" />{[request.city, request.country].filter(Boolean).join(", ") || "Non renseignée"}</p>
                    </div>
                    <div className="rounded-xl bg-black/20 p-3">
                      <p className="text-xs text-gray-500">Provenance / origine des produits</p><p className="mt-1 whitespace-pre-wrap text-sm text-gray-200">{request.product_source || "Non renseignée"}</p>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-300"><Package size={15} /> Produits proposés</h3>
                    <div className="rounded-xl bg-black/20 p-3">
                      <p className="whitespace-pre-wrap text-sm text-gray-200">{request.products_description || "Aucune description fournie."}</p>
                    </div>
                    {request.sample_product_images.length > 0 ? (
                      <div className="grid grid-cols-2 gap-2">
                        {request.sample_product_images.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-white/10"><img src={url} alt={`Produit exemple ${index + 1}`} className="aspect-square w-full object-cover" /><span className="block p-2 text-[11px] text-blue-300">Voir la photo {index + 1}</span></a>)}
                      </div>
                    ) : <div className="flex items-center gap-2 text-xs text-gray-500"><ImageIcon size={15} />Aucune photo jointe</div>}
                  </section>
                </div>

                <div className="mx-5 mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.06] p-3 text-xs text-emerald-200">
                  <ShieldCheck size={16} />
                  {request.legal_compliance_confirmed ? "Le candidat confirme respecter les règles de vente et les lois applicables." : "La confirmation de conformité est absente."}
                </div>

                <div className="border-t border-white/10 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                    <span className="inline-flex items-center gap-2"><Clock size={14} />Déposée le {new Date(request.created_at).toLocaleString("fr-FR")}</span>
                    <span>{request.reviewed_at ? `Traitée le ${new Date(request.reviewed_at).toLocaleString("fr-FR")}` : "À examiner"}</span>
                  </div>
                  {request.status === "pending" ? (
                    <>
                      <label className="mb-2 block text-xs font-semibold text-gray-300">Note ou motif de refus (facultatif)</label>
                      <textarea value={notes[request.id] || ""} onChange={(event) => setNotes(previous => ({ ...previous, [request.id]: event.target.value }))} maxLength={1000} placeholder="Ex. : demander une preuve d'origine ou retirer un produit non autorisé…" className="min-h-24 w-full rounded-xl border border-white/10 bg-[#080b12] p-3 text-sm text-white outline-none focus:border-purple-400" />
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button onClick={() => void review(request, "approved")} disabled={processingId === request.id || !request.legal_compliance_confirmed} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50"><CheckCircle2 size={17} />{processingId === request.id ? "Traitement…" : "Approuver et activer"}</button>
                        <button onClick={() => void review(request, "rejected")} disabled={processingId === request.id} className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50"><XCircle size={17} />Refuser</button>
                      </div>
                    </>
                  ) : request.status === "approved" ? (
                    <div className="space-y-3">
                      <div className={`rounded-xl p-3 text-xs ${request.applicant.seller_status === "suspended" ? "border border-red-500/20 bg-red-500/10 text-red-300" : "border border-emerald-500/20 bg-emerald-500/10 text-emerald-300"}`}>
                        {request.applicant.seller_status === "suspended" ? "Vendeur suspendu · ses produits actifs sont bloqués." : "Vendeur actif · boutique autorisée à vendre."}
                      </div>
                      {request.applicant.seller_status === "approved" && (
                        <>
                          <label className="block text-xs font-semibold text-gray-300">Motif obligatoire pour suspendre</label>
                          <textarea value={notes[request.id] || ""} onChange={(event) => setNotes(previous => ({ ...previous, [request.id]: event.target.value }))} maxLength={1000} placeholder="Décris l'infraction ou le motif de suspension…" className="min-h-20 w-full rounded-xl border border-white/10 bg-[#080b12] p-3 text-sm text-white outline-none focus:border-red-400" />
                          <button onClick={() => void moderateSeller(request, "suspend")} disabled={processingId === request.id} className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-50">
                            <XCircle size={17} />{processingId === request.id ? "Traitement…" : "Suspendre le vendeur et bloquer ses produits"}
                          </button>
                        </>
                      )}
                      {request.applicant.seller_status === "suspended" && (
                        <button onClick={() => void moderateSeller(request, "reactivate")} disabled={processingId === request.id} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
                          <CheckCircle2 size={17} />{processingId === request.id ? "Traitement…" : "Réactiver le vendeur"}
                        </button>
                      )}
                      {request.admin_note && <p className="rounded-xl bg-black/20 p-3 text-sm text-gray-300">Note administrative : {request.admin_note}</p>}
                    </div>
                  ) : request.admin_note ? <p className="rounded-xl bg-black/20 p-3 text-sm text-gray-300">Note administrative : {request.admin_note}</p> : null}
                </div>
              </article>
            ))}
          </div>
        )}
        <p className="mt-8 text-center text-xs text-gray-600">Réservé aux administrateurs Moshi · Les décisions sont contrôlées côté serveur et inscrites au journal administratif.</p>
      </div>
    </main>
  );
}
