"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Sparkles, Loader2, LockKeyhole, Crown, Video, UserRound,
  WandSparkles, Clock3, RefreshCw, XCircle, CheckCircle2, AlertCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type VideoOption = {
  id: string;
  caption: string | null;
  duration_seconds: number | null;
  view_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  share_count: number | null;
  created_at: string;
};

type HistoryItem = {
  id: string;
  audit_type: "video" | "account";
  status: string;
  score: number | null;
  created_at: string;
};

type StatusPayload = {
  isAdmin?: boolean;
  subscription: {
    status: string;
    active: boolean;
    current_period_end?: string | null;
    cancel_at_period_end?: boolean;
  };
  usage: {
    videoAudits: number;
    videoLimit: number | null;
    accountAudits: number;
    accountLimit: number | null;
  };
  history: HistoryItem[];
};

type AuditResult = {
  score: number;
  diagnosis: string;
  breakdown?: { hook?: number; retention?: number; engagement?: number; seo?: number };
  hooks?: string[];
  editing_advice?: string[];
  caption?: string;
  hashtags?: string[];
  strengths?: string[];
  blockers?: string[];
  priorities?: string[];
};

const initialManual = {
  title: "", description: "", hashtags: "", durationSeconds: "30",
  views: "0", likes: "0", comments: "0", shares: "0",
};

export default function ViralAIPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [videos, setVideos] = useState<VideoOption[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [manual, setManual] = useState(initialManual);
  const [mode, setMode] = useState<"video" | "account">("video");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadStatus = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/viral-ai/status", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible de charger Viral AI.");
      setStatus(data as StatusPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    let active = true;
    async function loadVideos() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/auth/login");
        return;
      }
      const { data } = await supabase
        .from("videos")
        .select("id,caption,duration_seconds,view_count,like_count,comment_count,share_count,created_at")
        .eq("user_id", user.id)
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(50);
      if (active) setVideos((data ?? []) as VideoOption[]);
    }
    void loadVideos();
    return () => { active = false; };
  }, [loadStatus, router, supabase]);

  useEffect(() => {
    const paymentState = new URLSearchParams(window.location.search).get("payment");
    if (paymentState === "failed") {
      setError("Le paiement n'a pas abouti. Aucun accès Viral AI n'a été activé.");
      return;
    }
    if (paymentState !== "success") return;

    setNotice("Paiement reçu. Nous vérifions la confirmation CinetPay…");
    let attempts = 0;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      attempts += 1;
      try {
        const response = await fetch("/api/viral-ai/status", { cache: "no-store" });
        const data = await response.json();
        if (response.ok) {
          setStatus(data as StatusPayload);
          if (data.subscription?.active) {
            window.clearInterval(timer);
            setNotice("Paiement confirmé : ton abonnement Viral AI est actif.");
          } else if (attempts >= 20) {
            window.clearInterval(timer);
            setNotice("Le paiement est en cours de confirmation. Actualise cette page dans un instant.");
          }
        } else if (attempts >= 20) {
          window.clearInterval(timer);
          setNotice("La confirmation prend plus de temps que prévu. Actualise cette page dans un instant.");
        }
      } catch {
        if (attempts >= 20) {
          window.clearInterval(timer);
          setNotice("La confirmation prend plus de temps que prévu. Actualise cette page dans un instant.");
        }
      } finally {
        checking = false;
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, []);

  async function subscribe() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/viral-ai/checkout", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.paymentUrl) throw new Error(data.error || "Paiement indisponible.");
      window.location.href = data.paymentUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de lancer le paiement.");
      setBusy(false);
    }
  }

  async function cancelRenewal() {
    if (busy || !window.confirm("Désactiver le prochain renouvellement de Viral AI ? Ton accès restera actif jusqu'à la fin de la période payée.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/viral-ai/cancel", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible de désactiver le renouvellement.");
      setNotice(data.message || "Renouvellement désactivé.");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur.");
    } finally {
      setBusy(false);
    }
  }

  async function runAudit() {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setResult(null);
    try {
      const body: Record<string, unknown> = { type: mode };
      if (mode === "video") {
        if (selectedVideoId) {
          body.videoId = selectedVideoId;
        } else {
          body.title = manual.title;
          body.description = manual.description;
          body.hashtags = manual.hashtags.split(/[\s,]+/).filter(Boolean).map(tag => tag.startsWith("#") ? tag : "#" + tag);
          body.durationSeconds = Number(manual.durationSeconds);
          body.views = Number(manual.views);
          body.likes = Number(manual.likes);
          body.comments = Number(manual.comments);
          body.shares = Number(manual.shares);
        }
      }
      const response = await fetch("/api/viral-ai/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Analyse impossible.");
      setResult(data.result as AuditResult);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analyse impossible.");
      await loadStatus();
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/viral-ai/audits/${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Analyse introuvable.");
      setMode(data.audit.audit_type);
      setResult(data.audit.result as AuditResult | null);
      setNotice("Ancienne analyse chargée depuis ton historique.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger l'analyse.");
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = status?.isAdmin === true;
  const active = isAdmin || !!status?.subscription?.active;
  const quotaReached = mode === "account"
    ? (status?.usage.accountAudits ?? 0) >= 2
    : (status?.usage.videoAudits ?? 0) >= 30;
  const selectedVideo = videos.find(video => video.id === selectedVideoId);

  return (
    <main className="min-h-[100dvh] bg-[#f7f6fb] pb-[calc(36px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-purple-100 bg-white/95 px-4 py-3 backdrop-blur">
        <button type="button" onClick={() => router.push("/settings")} aria-label="Retour aux paramètres" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50">
          <ArrowLeft className="h-5 w-5 text-gray-800" />
        </button>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pink-100 via-purple-100 to-blue-100 text-purple-700">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold text-gray-900">Viral AI</h1>
          <p className="text-[11px] text-gray-500">Ton coach de croissance vidéo</p>
        </div>
        <button type="button" onClick={() => void loadStatus()} className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-50 text-gray-600" aria-label="Actualiser">
          <RefreshCw className="h-4 w-4" />
        </button>
      </header>

      <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />{error}</div>}
        {notice && <div role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-purple-600" /></div>
        ) : !status ? (
          <section className="rounded-2xl border border-red-100 bg-white p-5 text-center shadow-sm">
            <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
            <h2 className="mt-2 text-sm font-extrabold text-gray-900">Viral AI est temporairement indisponible</h2>
            <p className="mt-1 text-xs leading-5 text-gray-600">Nous n'avons pas pu vérifier ton accès. Réessaie sans effectuer de paiement supplémentaire.</p>
            <button type="button" onClick={() => { setLoading(true); void loadStatus(); }} className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-600 to-blue-500 px-4 py-2 text-xs font-bold text-white">
              <RefreshCw className="h-4 w-4" /> Réessayer
            </button>
          </section>
        ) : !active ? (
          <section className="overflow-hidden rounded-3xl border border-purple-100 bg-white shadow-sm">
            <div className="bg-gradient-to-r from-[#fce7f3] via-[#ede9fe] to-[#dbeafe] p-6">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/80 text-purple-700 shadow-sm"><WandSparkles className="h-7 w-7" /></div>
              <p className="mt-4 text-xs font-extrabold uppercase tracking-[0.18em] text-purple-700">Moshi Creator Studio</p>
              <h2 className="mt-1 text-2xl font-black text-gray-900">Fais grandir tes vidéos.</h2>
              <p className="mt-2 max-w-sm text-sm leading-6 text-gray-700">Analyse tes publications, comprends ce qui bloque leur portée et reçois des conseils concrets pour progresser.</p>
            </div>
            <div className="p-5">
              <div className="flex items-end justify-between">
                <div><p className="text-sm font-bold text-gray-900">Viral AI Premium</p><p className="mt-1 text-xs text-gray-500">Audits vidéo, audit de compte et historique</p></div>
                <div className="text-right"><p className="text-2xl font-black text-gray-900">6 $</p><p className="text-[11px] text-gray-500">par mois</p></div>
              </div>
              <ul className="mt-4 space-y-2 text-sm text-gray-700">
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-purple-600" />30 audits vidéo par mois</li>
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-purple-600" />2 audits complets de compte par mois</li>
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-purple-600" />Conseils, hooks, légendes et hashtags</li>
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-purple-600" />Historique privé de tes analyses</li>
              </ul>
              <button type="button" onClick={() => void subscribe()} disabled={busy} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-600 to-blue-500 px-4 py-3 text-sm font-extrabold text-white shadow-md disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}Activer Viral AI
              </button>
              <p className="mt-3 text-center text-[11px] leading-5 text-gray-500">Paiement de 30 jours via CinetPay. Le renouvellement est manuel : aucun prélèvement automatique.</p>
            </div>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-gray-900">{isAdmin ? "Accès administrateur gratuit" : "Abonnement actif"}</p>
                  <p className="mt-1 text-xs text-gray-500">{isAdmin ? "Viral AI est offert à l'administration Moshi. Les quotas mensuels restent appliqués." : `Valable jusqu'au ${status?.subscription.current_period_end ? new Date(status.subscription.current_period_end).toLocaleDateString("fr-FR") : "—"}`}</p>
                </div>
                <span className="rounded-full bg-green-50 px-3 py-1 text-[11px] font-bold text-green-700">{isAdmin ? "ADMIN · GRATUIT" : "Actif"}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-purple-50 p-3"><p className="text-[11px] text-purple-700">Audits vidéo</p><p className="mt-1 text-xl font-black text-gray-900">{status?.usage.videoAudits ?? 0}<span className="text-xs font-semibold text-gray-500"> / 30</span></p></div>
                <div className="rounded-xl bg-blue-50 p-3"><p className="text-[11px] text-blue-700">Audits de compte</p><p className="mt-1 text-xl font-black text-gray-900">{status?.usage.accountAudits ?? 0}<span className="text-xs font-semibold text-gray-500"> / 2</span></p></div>
              </div>
              {!isAdmin && <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-[11px] text-gray-500">{status?.subscription.cancel_at_period_end ? "Renouvellement désactivé" : "Renouvellement manuel"}</p>
                {!status?.subscription.cancel_at_period_end && <button type="button" onClick={() => void cancelRenewal()} disabled={busy} className="text-[11px] font-bold text-red-600 underline">Ne pas renouveler</button>}
              </div>}
            </section>

            <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1">
                <button type="button" onClick={() => { setMode("video"); setResult(null); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "video" ? "bg-white text-purple-700 shadow-sm" : "text-gray-500"}`}><Video className="mr-1 inline h-4 w-4" />Audit vidéo</button>
                <button type="button" onClick={() => { setMode("account"); setResult(null); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "account" ? "bg-white text-purple-700 shadow-sm" : "text-gray-500"}`}><UserRound className="mr-1 inline h-4 w-4" />Mon compte</button>
              </div>

              {mode === "video" ? (
                <div className="mt-4 space-y-3">
                  <label className="block text-xs font-bold text-gray-700">Choisir une vidéo publiée sur Moshi</label>
                  <select value={selectedVideoId} onChange={event => setSelectedVideoId(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm">
                    <option value="">Saisir les informations manuellement</option>
                    {videos.map(video => <option key={video.id} value={video.id}>{(video.caption || "Vidéo sans légende").slice(0, 70)} · {video.view_count ?? 0} vues</option>)}
                  </select>
                  {selectedVideoId && selectedVideo ? (
                    <div className="rounded-xl bg-purple-50 p-3 text-xs leading-5 text-purple-800">
                      Vidéo sélectionnée : {selectedVideo.caption || "Sans légende"}<br />
                      {selectedVideo.view_count ?? 0} vues · {selectedVideo.like_count ?? 0} J'aime · {selectedVideo.comment_count ?? 0} commentaires · {selectedVideo.share_count ?? 0} partages
                    </div>
                  ) : (
                    <>
                      <input value={manual.title} onChange={e => setManual(v => ({ ...v, title: e.target.value }))} placeholder="Titre de la vidéo" className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm" />
                      <textarea value={manual.description} onChange={e => setManual(v => ({ ...v, description: e.target.value }))} placeholder="Description / légende" rows={3} className="w-full resize-y rounded-xl border border-gray-200 px-3 py-3 text-sm" />
                      <input value={manual.hashtags} onChange={e => setManual(v => ({ ...v, hashtags: e.target.value }))} placeholder="#hashtags séparés par des espaces" className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm" />
                      <div className="grid grid-cols-2 gap-2">
                        {([["durationSeconds","Durée (secondes)"],["views","Vues"],["likes","J'aime"],["comments","Commentaires"],["shares","Partages"]] as const).map(([key,label]) => (
                          <label key={key} className="text-[11px] font-semibold text-gray-500">{label}<input type="number" min="0" value={manual[key]} onChange={e => setManual(v => ({ ...v, [key]: e.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-900" /></label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="mt-4 rounded-xl bg-gradient-to-r from-purple-50 to-blue-50 p-4">
                  <p className="text-sm font-bold text-gray-900">Audit global de ton compte</p>
                  <p className="mt-1 text-xs leading-5 text-gray-600">Viral AI analysera jusqu'à tes 10 vidéos publiées les plus récentes pour identifier tes points forts, tes blocages et tes priorités de croissance.</p>
                </div>
              )}

              <button type="button" onClick={() => void runAudit()} disabled={busy || quotaReached} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-600 to-blue-500 px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{quotaReached ? "Quota mensuel atteint" : isAdmin ? "Lancer l'analyse (gratuit)" : "Lancer l'analyse"}
              </button>
            </section>

            {result && (
              <section className="space-y-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-pink-100 via-purple-100 to-blue-100"><span className="text-3xl font-black text-gray-900">{result.score}</span><span className="text-[10px] font-bold text-gray-600">/100</span></div>
                  <div><p className="text-sm font-extrabold text-gray-900">Ton score Viral</p><p className="mt-1 text-xs leading-5 text-gray-600">{result.diagnosis}</p></div>
                </div>
                {result.breakdown && <div className="grid grid-cols-2 gap-2">{([["hook","Accroche"],["retention","Rétention"],["engagement","Engagement"],["seo","Découvrabilité"]] as const).map(([key,label]) => <div key={key} className="rounded-xl bg-gray-50 p-3"><p className="text-[11px] text-gray-500">{label}</p><p className="text-lg font-black text-gray-900">{result.breakdown?.[key] ?? 0}/100</p></div>)}</div>}
                {result.hooks?.length ? <div><h3 className="text-xs font-extrabold text-gray-900">3 accroches à tester</h3><ul className="mt-2 space-y-2">{result.hooks.map((item,i) => <li key={i} className="rounded-xl bg-purple-50 p-3 text-sm text-purple-900">{item}</li>)}</ul></div> : null}
                {result.editing_advice?.length ? <div><h3 className="text-xs font-extrabold text-gray-900">Conseils de montage</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">{result.editing_advice.map((item,i) => <li key={i}>{item}</li>)}</ul></div> : null}
                {result.caption ? <div><h3 className="text-xs font-extrabold text-gray-900">Légende optimisée</h3><p className="mt-2 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{result.caption}</p></div> : null}
                {result.hashtags?.length ? <p className="text-sm font-semibold text-purple-700">{result.hashtags.join(" ")}</p> : null}
                {result.strengths?.length ? <div><h3 className="text-xs font-extrabold text-gray-900">Points forts</h3><ul className="mt-2 list-disc pl-5 text-sm text-gray-700">{result.strengths.map((item,i)=><li key={i}>{item}</li>)}</ul></div> : null}
                {result.blockers?.length ? <div><h3 className="text-xs font-extrabold text-gray-900">Freins identifiés</h3><ul className="mt-2 list-disc pl-5 text-sm text-gray-700">{result.blockers.map((item,i)=><li key={i}>{item}</li>)}</ul></div> : null}
                {result.priorities?.length ? <div><h3 className="text-xs font-extrabold text-gray-900">Tes prochaines priorités</h3><ol className="mt-2 list-decimal pl-5 text-sm text-gray-700">{result.priorities.map((item,i)=><li key={i}>{item}</li>)}</ol></div> : null}
              </section>
            )}
          </>
        )}

        {status?.history?.length ? (
          <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-gray-900"><Clock3 className="h-4 w-4 text-purple-600" />Historique des analyses</h2>
            <div className="mt-3 divide-y divide-gray-100">
              {status.history.map(item => <button type="button" key={item.id} onClick={() => void openHistory(item.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-purple-50/40">
                <div className="min-w-0"><p className="text-xs font-bold text-gray-800">{item.audit_type === "video" ? "Audit vidéo" : "Audit du compte"}</p><p className="mt-1 text-[10px] text-gray-500">{new Date(item.created_at).toLocaleString("fr-FR")}</p></div>
                <span className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-xs font-extrabold text-gray-700">{item.status === "completed" && item.score !== null ? item.score + "/100" : item.status === "failed" ? "Échec" : "En cours"}</span>
              </button>)}
            </div>
          </section>
        ) : null}

        <p className="px-3 text-center text-[10px] leading-5 text-gray-400">Les scores Viral AI sont des estimations d'aide à la création, pas une garantie de viralité. Tes analyses restent privées.</p>
      </div>
    </main>
  );
}
