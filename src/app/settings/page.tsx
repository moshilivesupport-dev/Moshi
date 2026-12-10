
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  UserRound,
  ShieldCheck,
  Wallet,
  LogOut,
  Settings,
  Loader2,
  AlertCircle,
  MessageCircle,
  Languages,
  Check,
  Coins,
  Store,
  Palette,
  Lock,
  Download,
  Headphones,
  Video,
  Sparkles,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  type MoshiCurrency,
  type MoshiLanguage,
} from "@/lib/currency";
import { useMoshiPreferences } from "@/components/providers/MoshiPreferencesProvider";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";

type AccountRole = "acheteur" | "vendeur" | "admin";
type ConversionStatus =
  | "pending"
  | "approved"
  | "rejected"
  | null;

type SettingItem = {
  title: string;
  description?: string;
  href?: string;
  icon: typeof UserRound;
  iconStyle: string;
  disabled?: boolean;
};

function SettingLink({ item }: { item: SettingItem }) {
  const Icon = item.icon;
  const { t } = useMoshiPreferences();

  const content = (
    <>
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.iconStyle}`}
      >
        <Icon className="h-5 w-5" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900">
          {t(item.title)}
        </p>

        {item.description && (
          <p className="mt-0.5 text-xs text-gray-500">
            {t(item.description)}
          </p>
        )}
      </div>

      {item.href && (
        <ChevronRight className="h-5 w-5 shrink-0 text-moshi-purple" />
      )}

      {item.disabled && (
        <span className="text-[10px] font-semibold text-gray-400">
          {t("Bientôt")}
        </span>
      )}
    </>
  );

  if (item.href) {
    return (
      <Link
        href={item.href}
        className="flex min-h-[62px] items-center gap-3 px-4 py-3 transition hover:bg-purple-50/40"
      >
        {content}
      </Link>
    );
  }

  return (
    <div
      aria-disabled="true"
      className={`flex min-h-[62px] items-center gap-3 px-4 py-3 ${
        item.disabled ? "opacity-70" : ""
      }`}
    >
      {content}
    </div>
  );
}

function SettingSection({
  title,
  items,
}: {
  title: string;
  items: SettingItem[];
}) {
  const { t } = useMoshiPreferences();

  return (
    <section>
      <h2 className="mb-2 px-1 text-sm font-bold text-gray-900">
        {t(title)}
      </h2>

      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm divide-y divide-gray-100">
        {items.map((item) => (
          <SettingLink key={item.title} item={item} />
        ))}
      </div>
    </section>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const {
    language: globalLanguage,
    currency: globalCurrency,
    setPreferences,
    t,
    ratesSource,
    ratesSourceUrl,
    rateDate,
    ratesDisclaimer,
    ratesError,
  } = useMoshiPreferences();

  const [userId, setUserId] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletionStep, setDeletionStep] = useState(1);
  const [deletionReason, setDeletionReason] = useState("");
  const [deletionUnderstood, setDeletionUnderstood] = useState(false);
  const [pendingDeletion, setPendingDeletion] = useState<{ scheduled_for: string } | null>(null);
  const { settings: appSettings, updateSetting: updateAppSetting, saved: settingsSaved, error: settingsError, retrySave } = useMoshiSettings();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [language, setLanguage] =
    useState<MoshiLanguage>(globalLanguage);

  const [currency, setCurrency] =
    useState<MoshiCurrency>(globalCurrency);

  const [role, setRole] =
    useState<AccountRole>("acheteur");

  const [conversionStatus, setConversionStatus] =
    useState<ConversionStatus>(null);
  const [sellerStatus, setSellerStatus] = useState<"none" | "pending" | "approved" | "rejected" | "suspended">("none");
  const [artistStatus, setArtistStatus] = useState<"none" | "pending" | "approved" | "rejected">("none");
  const [capabilitySaving, setCapabilitySaving] = useState<"seller" | "artist" | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setLanguage(globalLanguage);
    setCurrency(globalCurrency);
  }, [globalLanguage, globalCurrency]);

  useEffect(() => {
    let active = true;

    async function loadSettings() {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace("/auth/login");
          return;
        }

        if (!active) return;

        setUserId(user.id);

        const { data, error: profileError } = await supabase
          .from("profiles")
          .select(
            "preferred_language,preferred_currency,role,seller_status,artist_status"
          )
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!active) return;

        const savedLanguage =
          LANGUAGE_OPTIONS.find(
            (item) =>
              item.value === data?.preferred_language
          )?.value ?? "fr";

        const savedCurrency =
          CURRENCY_OPTIONS.find(
            (item) =>
              item.value === data?.preferred_currency
          )?.value ?? "XOF";

        setLanguage(savedLanguage);
        setCurrency(savedCurrency);

        setPreferences({
          language: savedLanguage,
          currency: savedCurrency,
        });

        setSellerStatus(
          data?.seller_status === "pending" ||
            data?.seller_status === "approved" ||
            data?.seller_status === "rejected" ||
            data?.seller_status === "suspended"
            ? data.seller_status
            : "none"
        );
        setArtistStatus(data?.artist_status === "pending" || data?.artist_status === "approved" || data?.artist_status === "rejected" ? data.artist_status : "none");

        const accountRole = data?.role;

        setRole(
          accountRole === "vendeur" ||
            accountRole === "admin"
            ? accountRole
            : "acheteur"
        );

        const {
          data: requestData,
          error: requestError,
        } = await supabase
          .from("seller_conversion_requests")
          .select("status")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (requestError) throw requestError;
        if (!active) return;

        setConversionStatus(
          requestData?.status === "pending" ||
            requestData?.status === "approved" ||
            requestData?.status === "rejected"
            ? requestData.status
            : null
        );
      } catch (err) {
        console.error("Chargement paramètres :", err);

        if (active) {
          setError(
            t("Impossible de charger les paramètres du compte.")
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSettings();

    return () => {
      active = false;
    };
  }, [supabase, router, setPreferences, t]);

  async function handleToggleAdminCapability(
    capability: "seller" | "artist",
    enabled: boolean
  ) {
    if (role !== "admin" || !userId || capabilitySaving) return;

    setCapabilitySaving(capability);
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
      if (!response.ok) {
        throw new Error(result.error || t("Impossible de modifier ce statut."));
      }

      const statuses = result.result || {};
      if (statuses.seller_status) setSellerStatus(statuses.seller_status);
      if (statuses.artist_status) setArtistStatus(statuses.artist_status);
      setSuccess(result.message || t("Statut mis à jour."));
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Impossible de modifier ce statut.")
      );
    } finally {
      setCapabilitySaving(null);
    }
  }

  async function savePreferences(
    nextLanguage: MoshiLanguage,
    nextCurrency: MoshiCurrency
  ) {
    if (saving || !userId) return;

    if (
      nextLanguage === language &&
      nextCurrency === currency
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          preferred_language: nextLanguage,
          preferred_currency: nextCurrency,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (updateError) throw updateError;

      setLanguage(nextLanguage);
      setCurrency(nextCurrency);

      setPreferences({
        language: nextLanguage,
        currency: nextCurrency,
      });
      if (nextLanguage !== language) {
        await updateAppSetting("language", nextLanguage);
      }

      setSuccess("Préférences enregistrées.");
      window.setTimeout(() => setSuccess(""), 2000);
    } catch (err) {
      console.error("Sauvegarde préférences :", err);

      setError(
        err instanceof Error
          ? err.message
          : t("Impossible d'enregistrer les préférences.")
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    if (
      !window.confirm(
        t("Veux-tu vraiment te déconnecter de Moshi ?")
      )
    ) {
      return;
    }

    setLoggingOut(true);
    setError("");

    try {
      const { error: logoutError } =
        await supabase.auth.signOut();

      if (logoutError) throw logoutError;

      router.replace("/auth/login");
      router.refresh();
    } catch (err) {
      console.error("Déconnexion :", err);

      setError(
        t("Impossible de te déconnecter. Réessaie.")
      );

      setLoggingOut(false);
    }
  }

  async function handleDeleteAccount() {
    if (deletingAccount) return;
    setDeletePassword("");
    setDeletionStep(1);
    setDeletionReason("");
    setDeletionUnderstood(false);
    setShowDeletePassword(true);
  }

  async function confirmDeleteAccount() {
    if (!deletePassword || deletingAccount) return;
    setDeletingAccount(true);
    setError("");
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword, reason: deletionReason, understood: deletionUnderstood }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || t("Impossible de supprimer le compte."));
      setShowDeletePassword(false);
      try { await supabase.auth.signOut(); } catch { /* Le compte est déjà supprimé côté serveur. */ }
      router.replace("/auth/login");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Impossible de supprimer le compte."));
      setDeletingAccount(false);
    }
  }

  function goBack() {
    if (userId) {
      router.push(`/profile/${userId}`);
    } else {
      router.push("/");
    }
  }

  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-10">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-purple-100 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            aria-label={t("Retour au profil")}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50"
          >
            <ArrowLeft className="h-5 w-5 text-gray-800" />
          </button>

          <div>
            <h1 className="text-lg font-extrabold text-gray-900">
              {t("Paramètres")}
            </h1>

            <p className="text-[11px] text-gray-500">
              {t("Personnalise ton expérience Moshi")}
            </p>
          </div>
        </div>

        <Settings className="h-6 w-6 text-moshi-purple" />
      </header>

      <div className="moshi-settings-scroll mx-auto max-w-xl space-y-5 px-4 py-5 pb-[calc(140px+env(safe-area-inset-bottom))]">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2 rounded-xl border border-green-100 bg-green-50 p-3 text-sm text-green-700">
            <Check className="h-5 w-5 shrink-0" />
            <span>{t(success)}</span>
          </div>
        )}
        {settingsSaved && <div role="status" className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-xs font-semibold text-green-700"><Check className="h-4 w-4" />Enregistré</div>}
        {settingsError && <div role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><AlertCircle className="h-4 w-4" />{settingsError}<button type="button" onClick={() => void retrySave()} className="ml-auto font-bold underline">Réessayer</button></div>}

        {role === "admin" && (
          <section className="rounded-2xl border border-purple-200 bg-white p-4 shadow-sm">
            <div className="mb-4">
              <h2 className="text-sm font-extrabold text-gray-900">{t("Statuts de mon compte administrateur")}</h2>
              <p className="mt-1 text-xs leading-5 text-gray-500">
                {t("Active ou désactive directement tes badges Vendeur et Artiste. Ton rôle administrateur et tes accès de gestion restent inchangés.")}
              </p>
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600"><Store className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-gray-900">{t("Badge Vendeur")}</p>
                  <p className="text-xs text-gray-600">{sellerStatus === "approved" ? t("Activé") : sellerStatus === "pending" ? t("Ancienne demande en attente") : t("Désactivé")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleAdminCapability("seller", sellerStatus !== "approved")}
                  disabled={capabilitySaving !== null}
                  className="min-h-10 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3 text-xs font-bold text-white disabled:opacity-50"
                >
                  {capabilitySaving === "seller" ? t("Enregistrement…") : sellerStatus === "approved" ? t("Désactiver") : t("Activer")}
                </button>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-pink-100 bg-pink-50/50 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-pink-600"><Sparkles className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-gray-900">{t("Badge Artiste")}</p>
                  <p className="text-xs text-gray-600">{artistStatus === "approved" ? t("Activé") : artistStatus === "pending" ? t("Ancienne demande en attente") : t("Désactivé")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleAdminCapability("artist", artistStatus !== "approved")}
                  disabled={capabilitySaving !== null}
                  className="min-h-10 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-sky-500 px-3 text-xs font-bold text-white disabled:opacity-50"
                >
                  {capabilitySaving === "artist" ? t("Enregistrement…") : artistStatus === "approved" ? t("Désactiver") : t("Activer")}
                </button>
              </div>
            </div>
          </section>
        )}

        {(role === "vendeur" || (role === "admin" && sellerStatus === "approved")) && (
          <section className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-gray-900">{t("Candidature vendeur approuvée")}</h2>
                <p className="mt-1 text-xs leading-5 text-gray-600">{t("Ton compte est maintenant activé comme vendeur. Tu peux gérer ta boutique et tes ventes depuis ton espace vendeur.")}</p>
                <Link href="/seller" className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-moshi-purple px-4 py-2 text-xs font-bold text-white transition hover:opacity-90">
                  {t("Ouvrir mon espace vendeur")}
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-pink-100 bg-white p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 via-purple-50 to-sky-50 text-pink-600"><Sparkles className="h-5 w-5"/></div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-bold text-gray-900">{t("Univers Artiste")}</h2>
              <p className="mt-1 text-xs leading-5 text-gray-500">{t("Mets en avant tes créations, tes sons et tes lives auprès de la communauté Moshi.")}</p>
              {artistStatus === "pending" && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">{t("Demande Artiste en attente de validation.")}</p>}
              {artistStatus === "approved" && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{t("Ton profil Artiste est validé.")}</p>}
              {artistStatus === "rejected" && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{t("Ta précédente demande a été refusée. Tu peux la renvoyer.")}</p>}
              {role === "admin" ? (
                <p className="mt-3 text-xs font-semibold text-purple-700">{t("Gestion directe disponible dans les statuts de ton compte administrateur ci-dessus.")}</p>
              ) : artistStatus !== "pending" && <Link href="/artist/apply" className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-sky-500 px-4 py-2 text-xs font-bold text-white">{artistStatus === "approved" ? t("Voir mon espace Artiste") : t("Devenir Artiste")}</Link>}
            </div>
          </div>
        </section>

        <Link href="/viral-ai" className="group flex items-center gap-3 overflow-hidden rounded-2xl border border-purple-100 bg-white p-4 shadow-sm transition hover:border-purple-200 hover:shadow-md">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-100 via-purple-100 to-blue-100 text-purple-700">
            <Sparkles className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-gray-900">{t("Viral AI")}</h2>
              <span className="rounded-full bg-gradient-to-r from-pink-100 to-blue-100 px-2 py-0.5 text-[9px] font-extrabold text-purple-700">6 $ / mois</span>
            </div>
            <p className="mt-1 text-xs text-gray-500">{t("Analyse tes vidéos et développe ton audience avec l’IA.")}</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-moshi-purple transition group-hover:translate-x-0.5" />
        </Link>

        {role === "acheteur" && (
          <section className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-pink-600">
                <Store className="h-5 w-5" />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-gray-900">
                  {t("Devenir vendeur")}
                </h2>

                <p className="mt-1 text-xs leading-5 text-gray-500">
                  {t(
                    "Envoie une demande à l'administration pour convertir ton compte acheteur en compte vendeur."
                  )}
                </p>

                {conversionStatus === "pending" && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
                    {t("Demande en attente de validation.")}
                  </p>
                )}

                {conversionStatus === "rejected" && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {t(
                      "Ta précédente demande a été refusée. Tu peux en envoyer une nouvelle."
                    )}
                  </p>
                )}

                {conversionStatus !== "pending" && (
                  <Link
                    href="/seller/apply"
                    className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-moshi-purple px-4 py-2 text-xs font-bold text-white transition hover:opacity-90"
                  >
                    {conversionStatus === "rejected"
                      ? t("Renvoyer une candidature")
                      : t("Remplir ma candidature vendeur")}
                  </Link>
                )}
              </div>
            </div>
          </section>
        )}

        <SettingSection
          title="Compte"
          items={[
            {
              title: "Informations du compte",
              description:
                "Consulter ton profil et tes informations",
              href: userId ? `/profile/${userId}` : "/",
              icon: UserRound,
              iconStyle: "bg-indigo-50 text-indigo-600",
            },
            {
              title: "Téléphone et e-mail",
              description: "Gérer tes coordonnées de contact",
              href: "/settings/contact",
              icon: MessageCircle,
              iconStyle: "bg-pink-50 text-pink-600",
            },
            {
              title: "Sécurité",
              description: "Protection et sécurité du compte",
              href: "/settings/security",
              icon: ShieldCheck,
              iconStyle: "bg-blue-50 text-blue-600",
            },
            {
              title: "Portefeuille",
              description: "Solde, transactions et retraits",
              href: "/wallet",
              icon: Wallet,
              iconStyle: "bg-purple-50 text-moshi-purple",
            },
            {
              title: "Certification du compte",
              description: "Demander la certification Moshi",
              href: "/verification/request",
              icon: ShieldCheck,
              iconStyle: "bg-purple-100 text-purple-700",
            },
            ...(role === "vendeur" || (role === "admin" && sellerStatus === "approved")
              ? [
                  {
                    title: "Espace vendeur",
                    description:
                      "Gérer ta boutique et tes ventes",
                    href: "/seller",
                    icon: Store,
                    iconStyle: "bg-pink-50 text-pink-600",
                  },
                ]
              : []),
          ]}
        />

        <section>
          <h2 className="mb-2 px-1 text-sm font-bold text-gray-900">
            {t("Affichage")}
          </h2>

          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm divide-y divide-gray-100">
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Languages className="h-5 w-5" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900">
                  {t("Langue")}
                </p>

                <p className="text-xs text-gray-500">
                  {t("Langue préférée")}
                </p>
              </div>

              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-moshi-purple" />
              ) : (
                <select
                  aria-label={t("Choisir la langue")}
                  value={language}
                  disabled={saving}
                  onChange={(event) =>
                    void savePreferences(
                      event.target.value as MoshiLanguage,
                      currency
                    )
                  }
                  className="max-w-[135px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs font-semibold text-gray-700 outline-none focus:border-moshi-purple"
                >
                  {LANGUAGE_OPTIONS.map((item) => (
                    <option
                      key={item.value}
                      value={item.value}
                    >
                      {item.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center gap-3 px-4 py-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Coins className="h-5 w-5" />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900">
                  {t("Devise")}
                </p>

                <p className="text-xs text-gray-500">
                  {t("Devise préférée")}
                </p>
              </div>

              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-moshi-purple" />
              ) : (
                <select
                  aria-label={t("Choisir la devise")}
                  value={currency}
                  disabled={saving}
                  onChange={(event) =>
                    void savePreferences(
                      language,
                      event.target.value as MoshiCurrency
                    )
                  }
                  className="max-w-[155px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs font-semibold text-gray-700 outline-none focus:border-moshi-purple"
                >
                  {CURRENCY_OPTIONS.map((item) => (
                    <option
                      key={item.value}
                      value={item.value}
                    >
                      {item.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {currency !== "XOF" && (
              <div className="bg-gray-50 px-4 py-3">
                <p className="text-xs leading-5 text-gray-600">
                  {t(ratesDisclaimer)}
                </p>

                {ratesError ? (
                  <p className="mt-1 text-xs text-amber-700">
                    {t("Conversion momentanément indisponible.")}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-gray-500">
                    {rateDate
                      ? `${t("Taux mis à jour le")} ${rateDate}`
                      : t("Chargement des taux...")}
                    {" · "}
                    <a
                      href={ratesSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-moshi-purple underline"
                    >
                      {ratesSource}
                    </a>
                  </p>
                )}
              </div>
            )}

            <Link href="/settings/appearance" className="flex min-h-[62px] items-center gap-3 px-4 py-3 transition hover:bg-purple-50/40">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-moshi-purple"><Palette className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">{t("Apparence")}</p><p className="text-xs text-gray-500">{t("Personnalisation de l'affichage")}</p></div>
              <ChevronRight className="h-5 w-5 shrink-0 text-moshi-purple" />
            </Link>

            <Link href="/settings/video" className="flex min-h-[62px] items-center gap-3 px-4 py-3 transition hover:bg-purple-50/40">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600"><Video className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">{t("Qualité vidéo")}</p><p className="text-xs text-gray-500">{t("Qualité de lecture et consommation de données")}</p></div>
              <ChevronRight className="h-5 w-5 shrink-0 text-moshi-purple" />
            </Link>
          </div>

          {saving && (
            <p className="mt-2 flex items-center gap-2 px-1 text-xs text-gray-500">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t("Enregistrement...")}
            </p>
          )}
        </section>

        <SettingSection
          title="Confidentialité"
          items={[
            {
              title: "Confidentialité",
              description:
                "Contrôle de la visibilité de ton compte",
              href: "/settings/privacy",
              icon: Lock,
              iconStyle: "bg-indigo-50 text-indigo-600",
            },
            {
              title: "Utilisateurs bloqués",
              description:
                "Consulter et débloquer des comptes",
              href: "/settings/blocked",
              icon: UserRound,
              iconStyle: "bg-red-50 text-red-500",
            },
            {
              title: "Télécharger mes données",
              description:
                "Obtenir une copie de tes informations",
              href: "/settings/data",
              icon: Download,
              iconStyle: "bg-gray-100 text-gray-600",
            },
          ]}
        />

        <section>
          <h2 className="mb-2 px-1 text-sm font-bold text-gray-900">{t("Notifications")}</h2>
          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm divide-y divide-gray-100">
            {([
              ["Lives et invitations", "live"],
              ["Messages", "messages"],
              ["Commandes", "orders"],
              ["Promotions", "promotions"],
            ] as const).map(([label, key]) => (
              <div key={key} className="flex items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">{t(label)}</p><p className="text-xs text-gray-500">{t("Notifications dans Moshi")}</p></div>
                <button type="button" role="switch" aria-checked={appSettings.notifications[key]} aria-label={label}
                  onClick={() => void updateAppSetting("notifications", { ...appSettings.notifications, [key]: !appSettings.notifications[key] })}
                  className={`relative h-7 w-12 rounded-full transition-colors ${appSettings.notifications[key] ? "moshi-gradient" : "bg-gray-200"}`}>
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${appSettings.notifications[key] ? "translate-x-6" : "translate-x-1"}`} />
                </button>
              </div>
            ))}
            <Link href="/settings/notifications" className="flex items-center justify-between px-4 py-3 text-xs font-bold text-moshi-purple">{t("Gérer toutes les notifications")}<ChevronRight className="h-4 w-4" /></Link>
          </div>
        </section>

        <SettingSection
          title="Assistance"
          items={[
            {
              title: "Centre d'aide et contact",
              description: "Contacter l'équipe Moshi",
              href: "/support/report-problem",
              icon: Headphones,
              iconStyle: "bg-orange-50 text-orange-600",
            },
            {
              title: "Signaler un problème",
              description: "Envoyer un signalement",
              href: "/support/report-problem",
              icon: MessageCircle,
              iconStyle: "bg-pink-50 text-pink-600",
            },
          ]}
        />

        <SettingSection
          title="Aide et informations légales"
          items={[
            {
              title: "Aide et support",
              description: "Consulter tes demandes et contacter Moshi",
              href: "/support/report-problem",
              icon: Headphones,
              iconStyle: "bg-orange-50 text-orange-600",
            },
            {
              title: "Informations légales",
              description: "Documents et informations de référence",
              href: "/legal",
              icon: ShieldCheck,
              iconStyle: "bg-sky-50 text-sky-600",
            },
          ]}
        />

        <section>
          <h2 className="mb-2 px-1 text-sm font-bold text-gray-900">{t("Zone sensible")}</h2>
          <div className="overflow-hidden rounded-2xl border border-red-100 bg-white shadow-sm divide-y divide-red-50">
            <button type="button" onClick={handleLogout} disabled={loggingOut} className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-red-50 disabled:opacity-60">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">{loggingOut ? <Loader2 className="h-5 w-5 animate-spin" /> : <LogOut className="h-5 w-5" />}</div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-red-600">{loggingOut ? t("Déconnexion...") : t("Se déconnecter")}</p><p className="text-xs text-gray-500">{t("Fermer ta session sur cet appareil")}</p></div>
              <ChevronRight className="h-5 w-5 text-gray-400" />
            </button>
            <button type="button" onClick={() => void handleDeleteAccount()} disabled={deletingAccount} className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-red-50 disabled:opacity-60">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">{deletingAccount ? <Loader2 className="h-5 w-5 animate-spin" /> : <AlertCircle className="h-5 w-5" />}</div>
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-red-700">{deletingAccount ? t("Suppression...") : t("Supprimer mon compte")}</p><p className="text-xs text-gray-500">{t("Suppression définitive après double confirmation")}</p></div>
              <ChevronRight className="h-5 w-5 text-gray-400" />
            </button>
          </div>
        </section>

        <div className="py-3 text-center">
          <p className="text-xs font-semibold text-gray-400">
            Moshi
          </p>

          <p className="mt-1 text-[10px] text-gray-400">
            {t("Paramètres de ton compte")}
          </p>
        </div>
      </div>

      {showDeletePassword && (
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="delete-account-title">
          <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div><p className="text-[10px] font-extrabold uppercase tracking-widest text-red-500">Étape {deletionStep}/4</p><h2 id="delete-account-title" className="mt-1 text-lg font-extrabold text-gray-900">Supprimer mon compte</h2></div>
              <button type="button" onClick={() => setShowDeletePassword(false)} className="rounded-full bg-gray-100 px-3 py-2 text-sm font-bold text-gray-600">Fermer</button>
            </div>
            <div className="mb-5 flex gap-1.5">{[1,2,3,4].map(n => <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= deletionStep ? "bg-red-500" : "bg-gray-100"}`} />)}</div>
            {deletionStep === 1 && <>
              <h3 className="font-bold text-gray-900">Ce qui change après ta demande</h3>
              <p className="mt-2 text-sm leading-6 text-gray-600">Ton profil sera masqué et tu seras déconnecté. Après 30 jours, le compte et ses données personnelles seront supprimés.</p>
              <div className="mt-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800"><p className="font-bold">Supprimés</p><p className="mt-1 text-xs leading-5">Profil, publications, médias associés et préférences personnelles.</p><p className="mt-3 font-bold">Conservés lorsque la loi l’exige</p><p className="mt-1 text-xs leading-5">Commandes, factures et justificatifs comptables nécessaires.</p></div>
              <p className="mt-3 text-xs leading-5 text-amber-700">Vérifie avant de continuer : commandes en cours, solde du portefeuille, gains vendeur non retirés et abonnements actifs peuvent nécessiter une régularisation.</p>
            </>}
            {deletionStep === 2 && <>
              <h3 className="font-bold text-gray-900">Avant de partir</h3>
              <p className="mt-2 text-sm text-gray-600">Tu peux choisir une solution moins définitive.</p>
              <Link href="/settings/data" onClick={() => setShowDeletePassword(false)} className="mt-3 block rounded-2xl border border-purple-100 p-4"><p className="text-sm font-bold text-moshi-purple">Télécharger mes données</p><p className="mt-1 text-xs text-gray-500">Récupérer une copie de tes informations.</p></Link>
              <div className="mt-2 rounded-2xl border border-gray-100 p-4"><p className="text-sm font-bold text-gray-800">Désactiver temporairement</p><p className="mt-1 text-xs text-gray-500">Tu peux simplement te déconnecter et revenir plus tard ; la désactivation temporaire dédiée n’est pas encore disponible.</p></div>
            </>}
            {deletionStep === 3 && <>
              <h3 className="font-bold text-gray-900">Pourquoi souhaites-tu partir ?</h3>
              <p className="mt-2 text-xs text-gray-500">Cette réponse est facultative et nous aide à améliorer Moshi.</p>
              <select value={deletionReason} onChange={e => setDeletionReason(e.target.value)} className="mt-3 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm"><option value="">Je préfère ne pas répondre</option><option value="not_useful">Je n’utilise plus Moshi</option><option value="privacy">Confidentialité</option><option value="technical">Problème technique</option><option value="other">Autre raison</option></select>
            </>}
            {deletionStep === 4 && <>
              <h3 className="font-bold text-gray-900">Confirmation sécurisée</h3>
              <p className="mt-2 text-xs leading-5 text-gray-600">La demande peut être annulée en te reconnectant dans les 30 jours.</p>
              <input type="password" autoComplete="current-password" value={deletePassword} onChange={event => setDeletePassword(event.target.value)} placeholder="Mot de passe actuel" className="mt-3 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm" />
              <label className="mt-4 flex items-start gap-3 text-xs leading-5 text-gray-700"><input type="checkbox" checked={deletionUnderstood} onChange={e => setDeletionUnderstood(e.target.checked)} className="mt-1 h-4 w-4 accent-red-600" />Je comprends que mon compte sera supprimé définitivement après 30 jours.</label>
              <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">Après confirmation, ton profil sera masqué et ta session sera fermée immédiatement.</p>
            </>}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => deletionStep === 1 ? setShowDeletePassword(false) : setDeletionStep(v => Math.max(1,v-1))} disabled={deletingAccount} className="flex-1 rounded-xl border border-gray-200 px-3 py-3 text-sm font-bold text-gray-700">{deletionStep === 1 ? "Annuler" : "Retour"}</button>
              {deletionStep < 4 ? <button type="button" onClick={() => setDeletionStep(v => Math.min(4,v+1))} className="flex-1 rounded-xl moshi-gradient px-3 py-3 text-sm font-bold text-white">Continuer</button> : <button type="button" onClick={() => void confirmDeleteAccount()} disabled={!deletePassword || !deletionUnderstood || deletingAccount} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-3 text-sm font-bold text-white disabled:opacity-40">{deletingAccount && <Loader2 className="h-4 w-4 animate-spin" />}Programmer la suppression</button>}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
