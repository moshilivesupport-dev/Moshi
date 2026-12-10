"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft, Palette, Video, LockKeyhole, Bell, Download, Check, Loader2,
  AlertCircle, Monitor, Moon, Sun, Smartphone, Wifi, ShieldCheck, Eye, EyeOff,
  ChevronRight, FileArchive, FileJson, RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  useMoshiSettings, type MoshiSettings, type PrivacyChoice, type VideoQuality,
} from "@/components/providers/MoshiSettingsProvider";

type Screen = "appearance" | "video" | "privacy" | "notifications" | "data";
type Choice<T extends string> = { value: T; label: string; detail?: string };

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? "moshi-gradient" : "bg-gray-200"}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-6" : "translate-x-1"}`} />
    </button>
  );
}

function SettingRow({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return <div className="flex items-center gap-3 px-4 py-3.5">
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      {description && <p className="mt-0.5 text-xs leading-5 text-gray-500">{description}</p>}
    </div>
    {children}
  </div>;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2">
    <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-gray-500">{title}</h2>
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm divide-y divide-gray-100">{children}</div>
  </section>;
}

function ChoiceGrid<T extends string>({ value, options, onChange }: { value: T; options: Choice<T>[]; onChange: (value: T) => void }) {
  return <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
    {options.map((option) => <button key={option.value} type="button" onClick={() => onChange(option.value)}
      className={`rounded-xl border p-3 text-left transition ${value === option.value ? "border-transparent moshi-gradient text-white shadow-md" : "border-gray-200 bg-white text-gray-800 hover:border-purple-200"}`}>
      <span className="block text-sm font-bold">{option.label}</span>
      {option.detail && <span className={`mt-1 block text-xs ${value === option.value ? "text-white/85" : "text-gray-500"}`}>{option.detail}</span>}
    </button>)}
  </div>;
}

const QUALITY: Choice<VideoQuality>[] = [
  { value: "auto", label: "Auto (recommandé)", detail: "S’adapte à ta connexion · ~200 Mo/h" },
  { value: "low", label: "Basse · 360p", detail: "~200 Mo/h" },
  { value: "medium", label: "Moyenne · 480p", detail: "~450 Mo/h" },
  { value: "high", label: "Haute · 720p", detail: "~1 Go/h" },
];
const PRIVACY: Choice<PrivacyChoice>[] = [
  { value: "everyone", label: "Tout le monde" },
  { value: "followers", label: "Abonnés" },
  { value: "nobody", label: "Personne" },
];

export default function SettingsDetailPage({ screen }: { screen: Screen }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { settings, ready, saving, saved, error, updateSetting, retrySave } = useMoshiSettings();
  const [exportCategories, setExportCategories] = useState(["profile", "posts", "orders", "gifts", "messages"]);
  const [exportFormat, setExportFormat] = useState<"zip" | "json">("zip");
  const [password, setPassword] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportRequest, setExportRequest] = useState<{ id: string; status: string; created_at: string; expires_at: string } | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [cacheClearing, setCacheClearing] = useState(false);
  const [cacheMessage, setCacheMessage] = useState("");
  const [cacheError, setCacheError] = useState("");
  const titles: Record<Screen, string> = {
    appearance: "Apparence", video: "Qualité vidéo", privacy: "Confidentialité",
    notifications: "Notifications", data: "Télécharger mes données",
  };
  const icons = { appearance: Palette, video: Video, privacy: LockKeyhole, notifications: Bell, data: Download };
  const Icon = icons[screen];
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">("default");

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    setNotificationPermission(Notification.permission);
  }, []);

  useEffect(() => {
    if (screen !== "data") return;
    let active = true;
    (async () => {
      setExportLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) { setExportLoading(false); return; }
      const { data } = await supabase.from("user_data_export_requests")
         .select("id,status,created_at,expires_at").eq("user_id", user.id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (active && data) setExportRequest(data);
      if (active) setExportLoading(false);
    })();
    return () => { active = false; };
  }, [screen, supabase]);

  async function change<K extends keyof MoshiSettings>(key: K, value: MoshiSettings[K]) {
    await updateSetting(key, value);
  }

  async function changeNotification<K extends keyof MoshiSettings["notifications"]>(
    key: K,
    value: MoshiSettings["notifications"][K]
  ) {
    if (key === "push" && value === true) {
      if (typeof window === "undefined" || !("Notification" in window)) {
        setNotificationPermission("unsupported");
        await change("notifications", { ...settings.notifications, push: false });
        return;
      }
      let permission = Notification.permission;
      if (permission === "default") {
        try {
          permission = await Notification.requestPermission();
        } catch (error) {
          console.error("Autorisation des notifications :", error);
          permission = Notification.permission;
        }
      }
      setNotificationPermission(permission);
      await change("notifications", { ...settings.notifications, push: permission === "granted" });
      return;
    }
    await change("notifications", { ...settings.notifications, [key]: value });
  }

  async function allowBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotificationPermission("unsupported");
      await change("notifications", { ...settings.notifications, push: false });
      return;
    }
    try {
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      setNotificationPermission(permission);
      await change("notifications", { ...settings.notifications, push: permission === "granted" });
    } catch (error) {
      console.error("Demande de permission des notifications :", error);
      setNotificationPermission(Notification.permission);
    }
  }

  async function requestArchive() {
    setExportError("");
    if (!password.trim()) { setExportError("Confirme ton mot de passe pour protéger cette demande."); return; }
    if (exportCategories.length === 0) { setExportError("Choisis au moins une catégorie."); return; }
    setRequesting(true);
    try {
      const response = await fetch("/api/settings/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, categories: exportCategories, format: exportFormat }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "La demande n’a pas été créée.");
      const request = result.request;
      if (!request?.id) throw new Error("La demande n’a pas été créée.");
      setExportRequest({ id: request.id, status: request.status || "ready", created_at: request.created_at || new Date().toISOString(), expires_at: request.expires_at });
      setPassword("");
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Impossible de demander l’archive.");
    } finally { setRequesting(false); }
  }

  async function clearAppCache() {
    setCacheMessage("");
    setCacheError("");
    if (!("caches" in window)) {
      setCacheError("Le navigateur ne prend pas en charge le nettoyage du cache hors ligne.");
      return;
    }
    setCacheClearing(true);
    try {
      const cacheNames = await window.caches.keys();
      const results = await Promise.all(cacheNames.map(name => window.caches.delete(name)));
      const removed = results.filter(Boolean).length;
      setCacheMessage(removed > 0 ? `${removed} cache(s) temporaire(s) supprimé(s).` : "Aucun cache hors ligne à supprimer.");
    } catch (e) {
      setCacheError(e instanceof Error ? e.message : "Impossible de nettoyer le cache.");
    } finally {
      setCacheClearing(false);
    }
  }

  const statusText = exportRequest?.status === "expired" || (exportRequest?.expires_at && new Date(exportRequest.expires_at) < new Date())
    ? "Expirée" : exportRequest?.status === "ready" ? "Prête à télécharger" : "En préparation";

  return <main className="min-h-[100dvh] bg-moshi-bg">
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-purple-100 bg-white/95 px-4 py-3 backdrop-blur">
      <button type="button" onClick={() => router.push("/settings")} aria-label="Retour aux paramètres"
        className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50"><ArrowLeft className="h-5 w-5 text-gray-800" /></button>
      <div className="min-w-0 flex-1">
        <h1 className="text-lg font-extrabold text-gray-900">{titles[screen]}</h1>
        <p className="text-[11px] text-gray-500">Personnalise ton expérience Moshi</p>
      </div>
      <Icon className="h-6 w-6 text-moshi-purple" />
    </header>

    <motion.div initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: settings.reducedMotion ? 0 : 0.22 }}
      className="moshi-settings-scroll mx-auto max-w-xl space-y-5 px-4 py-5 pb-[calc(132px+env(safe-area-inset-bottom))]">
      {(saved || saving) && <div role="status" className="flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2 text-xs font-semibold text-green-700">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        {saving ? "Enregistrement…" : "Enregistré"}
      </div>}
      {error && <div role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800"><AlertCircle className="h-4 w-4" />{error}<button onClick={() => void retrySave()} className="ml-auto font-bold underline">Réessayer</button></div>}

      {!ready ? <div className="space-y-3">{[1,2,3].map(n => <div key={n} className="h-20 animate-pulse rounded-2xl bg-white" />)}</div> : null}

      {ready && screen === "appearance" && <>
        <Group title="Thème">
          <div className="grid grid-cols-3 gap-2 p-3">
            {([
              ["light", "Clair", Sun, "bg-white border-gray-200"],
              ["dark", "Sombre", Moon, "bg-gray-900 border-gray-700"],
              ["system", "Automatique", Smartphone, "bg-gradient-to-r from-white to-gray-900 border-gray-300"],
            ] as const).map(([value,label,Preview,preview]) => <button key={value} type="button" onClick={() => void change("theme", value)}
              className={`rounded-xl border-2 p-3 text-center ${settings.theme === value ? "border-purple-400 ring-2 ring-purple-100" : "border-gray-100"}`}>
              <div className={`mx-auto mb-2 flex h-12 w-full items-center justify-center rounded-lg border ${preview}`}><Preview className={`h-5 w-5 ${value === "dark" ? "text-white" : "text-purple-500"}`} /></div>
              <span className="text-xs font-bold text-gray-800">{label}</span>
            </button>)}
          </div>
        </Group>
        <Group title="Couleur d’accent">
          <div className="grid grid-cols-4 gap-2 p-3">
            {([
              ["moshi","Moshi","linear-gradient(110deg,#ff8fb1,#9d7bea,#60a5fa)"],
              ["blue","Bleu","linear-gradient(110deg,#60a5fa,#3b82f6,#22d3ee)"],
              ["orange","Orange","linear-gradient(110deg,#fb923c,#f97316,#facc15)"],
              ["green","Vert","linear-gradient(110deg,#34d399,#10b981,#84cc16)"],
            ] as const).map(([value,label,gradient]) => <button key={value} type="button" onClick={() => void change("accent", value)}
              className={`rounded-xl border p-2 ${settings.accent === value ? "border-purple-500 ring-2 ring-purple-100" : "border-gray-100"}`}>
              <span className="mb-2 block h-8 rounded-lg" style={{ background: gradient }} />
              <span className="text-[11px] font-semibold text-gray-700">{label}</span>
            </button>)}
          </div>
        </Group>
        <Group title="Taille du texte">
          <div className="p-4">
            <ChoiceGrid value={settings.textSize} onChange={v => void change("textSize", v)} options={[
              {value:"small",label:"Petit",detail:"Aa"},
              {value:"normal",label:"Normal",detail:"Aa"},
              {value:"large",label:"Grand",detail:"Aa"},
            ]} />
            <p className="mt-3 rounded-xl bg-gray-50 p-3 text-center text-gray-700" style={{fontSize: settings.textSize === "small" ? 12 : settings.textSize === "large" ? 19 : 15}}>Aperçu du texte dans Moshi</p>
          </div>
          <SettingRow title="Animations réduites" description="Réduit les cœurs flottants, confettis et transitions.">
            <Switch checked={settings.reducedMotion} onChange={v => void change("reducedMotion", v)} label="Animations réduites" />
          </SettingRow>
        </Group>
      </>}

      {ready && screen === "video" && <>
        <Group title="Qualité de lecture des lives">
          <div className="p-4"><p className="mb-3 text-xs text-gray-500">Qualité générale utilisée lorsque le réseau n’est pas spécifié.</p><ChoiceGrid value={settings.playbackQuality} onChange={v => void change("playbackQuality", v)} options={QUALITY} /></div>
        </Group>
        <Group title="Selon le réseau">
          <div className="p-4 space-y-3">
            <div><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Wifi className="h-4 w-4 text-blue-500" /> Sur Wi-Fi</p><ChoiceGrid value={settings.wifiQuality} onChange={v => void change("wifiQuality", v)} options={QUALITY} /></div>
            <div className="border-t border-gray-100 pt-3"><p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4 text-orange-500" /> Sur données mobiles</p><ChoiceGrid value={settings.mobileQuality} onChange={v => void change("mobileQuality", v)} options={QUALITY} /></div>
          </div>
        </Group>
        <Group title="Économies de données">
          <SettingRow title="Économiseur de données" description="Limite la qualité, désactive la lecture automatique et les vidéos en arrière-plan.">
            <Switch checked={settings.dataSaver} onChange={v => void change("dataSaver", v)} label="Économiseur de données" />
          </SettingRow>
          <p className="px-4 pb-3 text-[11px] leading-5 text-gray-500">Sur certains iPhone, le navigateur ne communique pas l’état Wi-Fi/mobile à Moshi. Dans ce cas, le mode « Wi-Fi seulement » désactive la lecture automatique tant que le type de réseau n’est pas connu.</p>
          <SettingRow title="Lecture automatique des vidéos" description="Choisis quand les vidéos démarrent automatiquement.">
            <select value={settings.autoplay} onChange={e => void change("autoplay", e.target.value as MoshiSettings["autoplay"])} className="max-w-[145px] rounded-xl border border-gray-200 bg-white px-2 py-2 text-xs font-semibold">
              <option value="always">Toujours</option><option value="wifi">Wi-Fi seulement</option><option value="never">Jamais</option>
            </select>
          </SettingRow>
        </Group>
        <Group title="Diffusion vendeur">
          <div className="p-4">
            <p className="mb-3 text-xs text-gray-500">Qualité d’envoi de ta caméra pendant un live vendeur.</p>
            <ChoiceGrid value={settings.sellerUploadQuality} onChange={v => void change("sellerUploadQuality", v)} options={[
              {value:"auto",label:"Auto",detail:"S’adapte à la connexion"},
              {value:"480p",label:"480p",detail:"Connexion limitée"},
              {value:"720p",label:"720p",detail:"Bon équilibre"},
              {value:"1080p",label:"1080p",detail:"Connexion très stable"},
            ]} />
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">Si la connexion est faible, Moshi peut réduire la qualité pour éviter les coupures. Le réglage 1080p nécessite un débit montant stable.</p>
          </div>
        </Group>
      </>}

      {ready && screen === "privacy" && <>
        <Group title="Compte">
          <SettingRow title="Compte privé" description="Seuls tes abonnés approuvés voient ton contenu.">
            <Switch checked={settings.privateAccount} onChange={v => void change("privateAccount", v)} label="Compte privé" />
          </SettingRow>
          <SettingRow title="Abonnés et abonnements">
            <select value={settings.followerVisibility} onChange={e => void change("followerVisibility", e.target.value as MoshiSettings["followerVisibility"])} className="max-w-[145px] rounded-xl border border-gray-200 bg-white px-2 py-2 text-xs font-semibold"><option value="everyone">Tout le monde</option><option value="me">Moi seul</option></select>
          </SettingRow>
        </Group>
        <Group title="Interactions">
          {([
            ["Qui peut m’envoyer des messages", "messagePermission"],
            ["Qui peut commenter mes lives", "liveCommentPermission"],
            ["Qui peut m’inviter à un live", "liveInvitePermission"],
          ] as const).map(([label,key]) => <SettingRow key={key} title={label}>
            <select value={settings[key]} onChange={e => void change(key, e.target.value as PrivacyChoice)} className="max-w-[145px] rounded-xl border border-gray-200 bg-white px-2 py-2 text-xs font-semibold">
              {PRIVACY.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </SettingRow>)}
        </Group>
        <Group title="Duo, Collage et téléchargements">
          <div className="p-4">
            <p className="text-xs leading-5 text-gray-600">Les autorisations Duo et Collage utilisent le droit de partage de chaque vidéo source. Le téléchargement est également autorisé ou refusé vidéo par vidéo. Tu peux régler ces droits dans les options de publication ; les vidéos déjà publiées conservent leurs propres réglages.</p>
            <Link href="/create" className="mt-3 flex items-center justify-center rounded-xl border border-purple-200 px-4 py-3 text-xs font-bold text-moshi-purple">Créer une vidéo et régler ses autorisations</Link>
          </div>
        </Group>
        <Group title="Visibilité">
          <div className="flex items-center gap-3 px-4 py-3.5 opacity-60" aria-disabled="true">
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">Afficher mon statut en ligne</p><p className="text-xs text-gray-500">La présence globale sur les profils n’est pas encore disponible.</p></div>
            <span className="text-[10px] font-bold text-gray-400">Bientôt</span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5 opacity-60" aria-disabled="true">
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900">Apparaître dans les suggestions de comptes</p><p className="text-xs text-gray-500">Les suggestions de comptes ne sont pas encore activées dans Moshi.</p></div>
            <span className="text-[10px] font-bold text-gray-400">Bientôt</span>
          </div>
          <SettingRow title="Activité dans Top donateurs" description="Désactivé : ton nom est masqué dans le classement."><Switch checked={settings.showGiftActivity} onChange={v => void change("showGiftActivity", v)} label="Afficher mon activité de dons" /></SettingRow>
          <Link href="/settings/blocked" className="flex items-center gap-3 px-4 py-4 text-sm font-semibold text-gray-800"><EyeOff className="h-5 w-5 text-red-500" /> Utilisateurs bloqués <ChevronRight className="ml-auto h-5 w-5 text-moshi-purple" /></Link>
        </Group>
      </>}

      {ready && screen === "notifications" && <>
        <Group title="Notifications">
          <SettingRow title="Notifications activées" description="Autoriser les alertes Moshi sur cet appareil">
            <Switch checked={settings.notifications.push} onChange={v => void changeNotification("push", v)} label="Notifications activées" />
          </SettingRow>
          {notificationPermission === "denied" && <div className="m-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">Les notifications sont bloquées par le téléphone. Ouvre les réglages du navigateur ou de l’application pour les autoriser.<button type="button" onClick={() => window.alert("Sur iPhone : Réglages → Notifications → Moshi ou Safari → Autoriser les notifications.")} className="mt-2 block font-bold underline">Ouvrir les réglages</button></div>}
          {settings.notifications.push && notificationPermission === "default" && <div className="m-3 rounded-xl bg-purple-50 p-3 text-xs text-purple-800">Les alertes sont activées dans Moshi, mais ton navigateur n’a pas encore donné son autorisation. Autorise-les pour les recevoir sur cet appareil.<button type="button" onClick={() => void allowBrowserNotifications()} className="mt-2 block font-bold underline">Autoriser les notifications</button></div>}
          {notificationPermission === "unsupported" && <p className="m-3 rounded-xl bg-gray-50 p-3 text-xs text-gray-500">Les notifications push ne sont pas prises en charge dans ce navigateur.</p>}
        </Group>
        <div>
          <Group title="Activité">
            {([
              ["Lives des comptes suivis", "followedLives", "Quand un compte suivi démarre un live"],
              ["Rappels de lives planifiés", "liveReminder", "15 minutes avant le début"],
              ["Invitations LIVE et Match", "liveInvitations", "Invitations pour rejoindre un live comme invité ou participer à un battle"],
              ["Messages", "messages", "Nouveaux messages privés"],
              ["J’aime sur mes vidéos", "videoLikes", "Quand quelqu’un aime une de tes vidéos"],
              ["Commentaires et mentions", "comments", "Quand quelqu’un commente ou te mentionne"],
              ["J’aime sur mes stories", "storyLikes", "Quand quelqu’un aime une de tes stories"],
              ["Republications de mes vidéos", "videoReposts", "Quand quelqu’un republie une de tes vidéos"],
              ["Nouveaux abonnés", "followers", "Quand un compte commence à te suivre"],
              ["Cadeaux reçus", "gifts", "Quand tu reçois un cadeau pendant un live"],
              ["Commandes et livraison", "orders", "Paiement, expédition et livraison · activé par défaut"],
              ["Portefeuille et recharges", "wallet", "Recharges de coins et remboursements"],
              ["Promotions et ventes flash", "promotions", "Offres et réductions de la boutique"],
              ["Nouveautés Moshi", "moshiNews", "Conseils et nouvelles fonctionnalités"],
            ] as const).map(([label,key,description]) => <SettingRow key={key} title={label} description={description}>
              <Switch checked={settings.notifications[key]} onChange={v => void changeNotification(key, v)} label={label} />
            </SettingRow>)}
            <SettingRow title="Cloche seulement" description="Rappels dans Moshi, sans notification push pour les lives">
              <Switch checked={settings.notifications.liveBellOnly} onChange={v => void changeNotification("liveBellOnly", v)} label="Cloche seulement" />
            </SettingRow>
            <SettingRow title="Aperçu des messages" description="Afficher un extrait du message dans l’alerte">
              <Switch checked={settings.notifications.previewMessages} onChange={v => void changeNotification("previewMessages", v)} label="Aperçu des messages" />
            </SettingRow>
          </Group>
          <Group title="Heures calmes">
            <SettingRow title="Activer les heures calmes" description="Suspendre les alertes non urgentes">
              <Switch checked={settings.notifications.quietHours} onChange={v => void changeNotification("quietHours", v)} label="Heures calmes" />
            </SettingRow>
            <div className={`grid grid-cols-2 gap-3 p-4 ${settings.notifications.quietHours ? "" : "opacity-40"}`}>
              <label className="text-xs font-semibold text-gray-600">Début<input type="time" disabled={!settings.notifications.quietHours} value={settings.notifications.quietStart} onChange={e => void changeNotification("quietStart", e.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" /></label>
              <label className="text-xs font-semibold text-gray-600">Fin<input type="time" disabled={!settings.notifications.quietHours} value={settings.notifications.quietEnd} onChange={e => void changeNotification("quietEnd", e.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900" /></label>
            </div>
          </Group>
          <Group title="Canaux et sons">
            {([
              ["E-mail", "email"],
              ["SMS (commandes uniquement)", "sms"],
              ["Son", "sound"],
              ["Vibration", "vibration"],
              ["Badge du nombre de non lus", "unreadBadge"],
            ] as const).map(([label,key]) => <SettingRow key={key} title={label}>
              <Switch checked={settings.notifications[key]} onChange={v => void changeNotification(key, v)} label={label} />
            </SettingRow>)}
          </Group>
        </div>
        <Group title="Sécurité">
          <SettingRow title="Sécurité du compte" description="Alertes de sécurité toujours activées">
            <span className="rounded-full bg-green-50 px-3 py-1 text-[10px] font-bold text-green-700">Obligatoire</span>
          </SettingRow>
        </Group>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { if (window.confirm("Désactiver toutes les notifications non obligatoires ?")) void change("notifications", { ...settings.notifications, live:false, followedLives:false, liveReminder:false, messages:false, comments:false, videoLikes:false, storyLikes:false, wallet:false, liveInvitations:false, videoReposts:false, followers:false, gifts:false, orders:false, promotions:false, moshiNews:false, push:false }); }} className="rounded-xl border border-gray-200 bg-white px-3 py-3 text-xs font-bold text-gray-700">Tout désactiver</button>
          <button type="button" onClick={() => { if (window.confirm("Rétablir les réglages de notification par défaut ?")) void change("notifications", { ...settings.notifications, live:true, followedLives:true, liveReminder:true, messages:true, comments:true, videoLikes:true, storyLikes:true, wallet:true, liveInvitations:true, videoReposts:true, followers:true, gifts:true, orders:true, promotions:false, moshiNews:false, push:true, email:true, sms:false, sound:true, vibration:true, unreadBadge:true, security:true }); }} className="rounded-xl moshi-gradient px-3 py-3 text-xs font-bold text-white">Rétablir par défaut</button>
        </div>
      </>}
      {ready && screen === "data" && <>
        <div className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-moshi-purple"><FileArchive className="h-5 w-5" /></div>
          <h2 className="text-sm font-bold text-gray-900">Une copie de tes données Moshi</h2>
          <p className="mt-1 text-xs leading-5 text-gray-500">L’archive peut inclure ton profil, tes publications, tes commandes, ton historique des cadeaux et tes messages. Les médias stockés sur Cloudflare R2 sont fournis sous forme de liens et métadonnées, pas copiés dans l’archive.</p>
        </div>
        <Group title="Données à inclure">
          {([
            ["profile","Profil et informations du compte"],
            ["posts","Publications, vidéos et stories"],
            ["orders","Commandes et achats"],
            ["gifts","Historique des cadeaux envoyés/reçus"],
            ["messages","Messages de conversation"],
          ] as const).map(([key,label]) => <label key={key} className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-gray-800">
            <input type="checkbox" checked={exportCategories.includes(key)} onChange={e => setExportCategories(old => e.target.checked ? [...old,key] : old.filter(x => x !== key))} className="h-4 w-4 accent-purple-600" />{label}
          </label>)}
        </Group>
        <Group title="Format de l’archive">
          <div className="grid grid-cols-2 gap-2 p-3">
            <button type="button" onClick={() => setExportFormat("zip")} className={`flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold ${exportFormat === "zip" ? "border-purple-400 bg-purple-50 text-purple-700" : "border-gray-200"}`}><FileArchive className="h-5 w-5" /> Fichier ZIP</button>
            <button type="button" onClick={() => setExportFormat("json")} className={`flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold ${exportFormat === "json" ? "border-purple-400 bg-purple-50 text-purple-700" : "border-gray-200"}`}><FileJson className="h-5 w-5" /> JSON</button>
          </div>
        </Group>
        <Group title="Confirmation sécurisée">
          <div className="p-4 space-y-3">
            <label className="block text-xs font-semibold text-gray-600" htmlFor="export-password">Mot de passe du compte</label>
            <input id="export-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Confirme ton mot de passe" className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm" />
            {exportError && <p role="alert" className="text-xs text-red-600">{exportError}</p>}
            <button type="button" onClick={() => void requestArchive()} disabled={requesting || exportLoading || !!(exportRequest && (exportRequest.status === "preparing" || new Date(exportRequest.created_at).getTime() > Date.now() - 24 * 60 * 60 * 1000))}
              className="flex w-full items-center justify-center gap-2 rounded-xl moshi-gradient px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
              {requesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Demander mon archive
            </button>
            <p className="text-[11px] leading-5 text-gray-500">Une seule demande à la fois. Une nouvelle demande est possible après 24 h. Le lien est valable 7 jours.</p>
          </div>
        </Group>
        <Group title="État de ta demande">
          {exportLoading ? <div className="p-5 text-center text-sm text-gray-500"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Chargement…</div> : exportRequest ? <div className="p-4">
            <p className="text-sm font-bold text-gray-900">{statusText}</p>
            <p className="mt-1 text-xs text-gray-500">Expire le {new Date(exportRequest.expires_at).toLocaleString("fr-FR")}</p>
            {statusText === "Prête à télécharger" && <a href={`/api/settings/export?id=${encodeURIComponent(exportRequest.id)}`} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 py-3 text-sm font-bold text-white"><Download className="h-4 w-4" /> Télécharger l’archive</a>}
          </div> : <p className="p-4 text-sm text-gray-500">Aucune demande d’archive pour le moment.</p>}
        </Group>
        <Group title="Cache de l’application">
          <div className="p-4">
            <p className="text-xs leading-5 text-gray-600">Supprime uniquement les caches hors ligne enregistrés par Moshi dans ce navigateur. Cela ne supprime ni ton compte, ni tes messages, ni tes publications, ni ta session. Le cache réseau géré directement par le navigateur n’est pas concerné.</p>
            {cacheMessage && <p role="status" className="mt-3 rounded-lg bg-green-50 p-2 text-xs text-green-700">{cacheMessage}</p>}
            {cacheError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{cacheError}</p>}
            <button type="button" onClick={() => void clearAppCache()} disabled={cacheClearing} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-xs font-bold text-gray-700 disabled:opacity-50">
              {cacheClearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {cacheClearing ? "Nettoyage…" : "Vider le cache hors ligne"}
            </button>
          </div>
        </Group>
      </>}
    </motion.div>
  </main>;
}
