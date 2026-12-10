"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleAlert,
  Loader2,
  Music2,
  ShieldCheck,
  Sparkles,
  Store,
  WandSparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useMoshiPreferences } from "@/components/providers/MoshiPreferencesProvider";

type AccountRole = "acheteur" | "vendeur" | "admin";
type SellerStatus = "none" | "pending" | "approved" | "rejected" | "suspended";
type ArtistStatus = "none" | "pending" | "approved" | "rejected";

function StatusLabel({ status, kind }: { status: string; kind: "seller" | "artist" }) {
  const { t } = useMoshiPreferences();
  const label =
    status === "approved" ? t("Activé") :
    status === "pending" ? t("Demande en attente") :
    status === "rejected" ? t("Demande refusée") :
    status === "suspended" ? t("Statut suspendu") :
    t("Non activé");
  const style =
    status === "approved" ? "bg-emerald-50 text-emerald-700" :
    status === "pending" ? "bg-amber-50 text-amber-700" :
    status === "rejected" || status === "suspended" ? "bg-rose-50 text-rose-700" :
    "bg-gray-100 text-gray-600";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${style}`} aria-label={kind === "seller" ? t("Statut Vendeur") : t("Statut Artiste")}>{label}</span>;
}

export default function CreatorSpacePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { t } = useMoshiPreferences();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<AccountRole>("acheteur");
  const [sellerStatus, setSellerStatus] = useState<SellerStatus>("none");
  const [artistStatus, setArtistStatus] = useState<ArtistStatus>("none");
  const [sellerRequestStatus, setSellerRequestStatus] = useState<string | null>(null);
  const [artistRequestStatus, setArtistRequestStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState<"seller" | "artist" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) {
          router.replace("/auth/login");
          return;
        }

        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("role,seller_status,artist_status")
          .eq("id", user.id)
          .maybeSingle();
        if (profileError) throw profileError;
        if (!active) return;

        setRole(data?.role === "admin" || data?.role === "vendeur" ? data.role : "acheteur");
        setSellerStatus(
          data?.seller_status === "pending" || data?.seller_status === "approved" ||
          data?.seller_status === "rejected" || data?.seller_status === "suspended"
            ? data.seller_status : "none"
        );
        setArtistStatus(
          data?.artist_status === "pending" || data?.artist_status === "approved" ||
          data?.artist_status === "rejected" ? data.artist_status : "none"
        );

        const [sellerRequest, artistRequest] = await Promise.all([
          supabase.from("seller_conversion_requests").select("status").eq("user_id", user.id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle(),
          supabase.from("artist_conversion_requests").select("status").eq("user_id", user.id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (!active) return;
        if (sellerRequest.error) throw sellerRequest.error;
        if (artistRequest.error) throw artistRequest.error;
        setSellerRequestStatus(sellerRequest.data?.status ?? null);
        setArtistRequestStatus(artistRequest.data?.status ?? null);
      } catch (cause) {
        console.error("Chargement de l'espace Créateurs :", cause);
        if (active) setError(t("Impossible de charger tes statuts. Réessaie."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [router, supabase, t]);

  async function toggleAdminCapability(capability: "seller" | "artist", enabled: boolean) {
    if (role !== "admin" || saving) return;
    setSaving(capability);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/admin/account-capabilities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ capability, enabled }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || t("Impossible de modifier ce statut."));
      const statuses = result.result || {};
      if (statuses.seller_status) setSellerStatus(statuses.seller_status);
      if (statuses.artist_status) setArtistStatus(statuses.artist_status);
      setSuccess(result.message || t("Statut mis à jour."));
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("Impossible de modifier ce statut."));
    } finally {
      setSaving(null);
    }
  }

  if (loading) {
    return <main className="flex min-h-[100dvh] items-center justify-center bg-[#F8F6FC] text-gray-600"><Loader2 className="mr-2 h-5 w-5 animate-spin" />{t("Chargement…")}</main>;
  }

  const isSeller = role === "vendeur" || (role === "admin" && sellerStatus === "approved");
  const isArtist = artistStatus === "approved";

  return (
    <main className="min-h-[100dvh] bg-gradient-to-b from-[#FFF8FC] via-[#F8F6FF] to-[#F3F8FF] pb-[calc(112px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-purple-100/80 bg-white/90 px-4 py-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <button type="button" onClick={() => router.push("/settings")} aria-label={t("Retour aux paramètres")} className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700"><ArrowLeft className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-purple-600">Moshi Creators</p>
            <h1 className="text-lg font-extrabold text-[#241B3A]">{t("Espace Créateurs")}</h1>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pink-100 via-purple-100 to-sky-100 text-purple-700"><Sparkles className="h-5 w-5" /></div>
        </div>
      </header>

      <div className="mx-auto max-w-xl space-y-5 px-4 py-5">
        <section className="overflow-hidden rounded-3xl border border-white bg-white/90 p-5 shadow-sm">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-pink-50 via-purple-50 to-sky-50 px-3 py-1.5 text-[11px] font-bold text-purple-700"><WandSparkles className="h-3.5 w-3.5" /> {t("Ton espace pour créer et vendre")}</div>
          <h2 className="text-xl font-black leading-tight text-[#241B3A]">{t("Développe ton univers sur Moshi")}</h2>
          <p className="mt-2 text-sm leading-6 text-gray-600">{t("Retrouve ici tes statuts, tes espaces professionnels et les outils pour faire grandir ton audience.")}</p>
        </section>

        {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700"><CircleAlert className="h-5 w-5 shrink-0" />{error}</div>}
        {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-700"><Check className="h-4 w-4 shrink-0" />{success}</div>}

        {role === "admin" && (
          <section className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-700"><ShieldCheck className="h-5 w-5" /></div>
              <div><h2 className="text-sm font-extrabold text-[#241B3A]">{t("Statuts de mon compte administrateur")}</h2><p className="mt-1 text-xs leading-5 text-gray-500">{t("Active ou désactive directement tes badges Vendeur et Artiste. Ton rôle administrateur reste inchangé.")}</p></div>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600"><Store className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-gray-900">{t("Badge Vendeur")}</p><div className="mt-1"><StatusLabel status={sellerStatus} kind="seller" /></div></div>
                <button type="button" aria-label={sellerStatus === "approved" ? t("Désactiver le badge Vendeur") : t("Activer le badge Vendeur")} onClick={() => void toggleAdminCapability("seller", sellerStatus !== "approved")} disabled={saving !== null} className="min-h-10 rounded-xl bg-gradient-to-r from-purple-600 to-blue-500 px-3 text-xs font-bold text-white disabled:opacity-50">{saving === "seller" ? t("Enregistrement…") : sellerStatus === "approved" ? t("Désactiver") : t("Activer")}</button>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-pink-600"><Music2 className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-gray-900">{t("Badge Artiste")}</p><div className="mt-1"><StatusLabel status={artistStatus} kind="artist" /></div></div>
                <button type="button" aria-label={artistStatus === "approved" ? t("Désactiver le badge Artiste") : t("Activer le badge Artiste")} onClick={() => void toggleAdminCapability("artist", artistStatus !== "approved")} disabled={saving !== null} className="min-h-10 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-sky-500 px-3 text-xs font-bold text-white disabled:opacity-50">{saving === "artist" ? t("Enregistrement…") : artistStatus === "approved" ? t("Désactiver") : t("Activer")}</button>
              </div>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Store className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-extrabold text-[#241B3A]">{t("Espace Vendeur")}</h2><StatusLabel status={role === "admin" ? sellerStatus : isSeller ? "approved" : sellerStatus} kind="seller" /></div>
              <p className="mt-1 text-xs leading-5 text-gray-500">{t("Gère ta boutique, tes produits, tes commandes et tes ventes depuis ton espace dédié.")}</p>
              {sellerStatus === "pending" && role !== "admin" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">{t("Ta demande vendeur est en attente de validation.")}</p>}
              {sellerStatus === "rejected" && role !== "admin" && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{t("Ta demande vendeur a été refusée. Tu peux envoyer une nouvelle candidature.")}</p>}
              {isSeller ? <Link href="/seller" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#5B35A5] px-4 py-2 text-xs font-bold text-white">{t("Ouvrir mon espace vendeur")}<ArrowRight className="h-4 w-4" /></Link>
                : role === "admin" ? null : sellerRequestStatus === "pending" ? null : <Link href="/seller/apply" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-blue-500 px-4 py-2 text-xs font-bold text-white">{sellerRequestStatus === "rejected" ? t("Renvoyer ma candidature") : t("Devenir vendeur")}<ChevronRight className="h-4 w-4" /></Link>}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 via-purple-50 to-sky-50 text-purple-700"><Music2 className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-extrabold text-[#241B3A]">{t("Univers Artiste")}</h2><StatusLabel status={artistStatus} kind="artist" /></div>
              <p className="mt-1 text-xs leading-5 text-gray-500">{t("Mets en avant tes créations, tes sons et tes lives auprès de la communauté Moshi.")}</p>
              {artistStatus === "pending" && role !== "admin" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">{t("Ta demande Artiste est en attente de validation.")}</p>}
              {artistStatus === "rejected" && role !== "admin" && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{t("Ta précédente demande Artiste a été refusée. Tu peux la renvoyer.")}</p>}
              {isArtist ? <Link href="/artist/apply" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-sky-500 px-4 py-2 text-xs font-bold text-white">{t("Accéder à mon espace Artiste")}<ArrowRight className="h-4 w-4" /></Link>
                : role === "admin" || artistStatus === "pending" ? null : <Link href="/artist/apply" className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-sky-500 px-4 py-2 text-xs font-bold text-white">{artistRequestStatus === "rejected" ? t("Renvoyer ma candidature") : t("Devenir Artiste")}<ChevronRight className="h-4 w-4" /></Link>}
            </div>
          </div>
        </section>

        <Link href="/viral-ai" className="group flex items-center gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm transition hover:border-purple-200 hover:shadow-md">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-100 via-purple-100 to-blue-100 text-purple-700"><Sparkles className="h-6 w-6" /></div>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-extrabold text-[#241B3A]">{t("Viral AI")}</h2><span className="rounded-full bg-gradient-to-r from-pink-50 to-blue-50 px-2 py-0.5 text-[9px] font-extrabold text-purple-700">6 $ / mois</span></div><p className="mt-1 text-xs leading-5 text-gray-500">{t("Analyse tes vidéos et développe ton audience avec l’IA.")}</p></div>
          <ChevronRight className="h-5 w-5 shrink-0 text-purple-600 transition group-hover:translate-x-0.5" />
        </Link>

        <Link href="/verification/request" className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm transition hover:border-purple-100">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><BadgeCheck className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1"><h2 className="text-sm font-bold text-[#241B3A]">{t("Certification du compte")}</h2><p className="mt-1 text-xs text-gray-500">{t("Consulter ou demander la certification Moshi.")}</p></div>
          <ChevronRight className="h-5 w-5 text-purple-600" />
        </Link>
      </div>
    </main>
  );
}
