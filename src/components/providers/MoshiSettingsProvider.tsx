"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { MotionConfig } from "framer-motion";

export type MoshiTheme = "light" | "dark" | "system";
export type MoshiAccent = "moshi" | "blue" | "orange" | "green";
export type MoshiTextSize = "small" | "normal" | "large";
export type VideoQuality = "auto" | "low" | "medium" | "high";
export type AutoPlayMode = "always" | "wifi" | "never";
export type UploadQuality = "auto" | "480p" | "720p" | "1080p";
export type PrivacyChoice = "everyone" | "followers" | "nobody" | "me";

export type MoshiSettings = {
  theme: MoshiTheme;
  accent: MoshiAccent;
  textSize: MoshiTextSize;
  reducedMotion: boolean;
  language: "fr" | "en" | "pt" | "es" | "ar";
  playbackQuality: VideoQuality;
  mobileQuality: VideoQuality;
  wifiQuality: VideoQuality;
  dataSaver: boolean;
  autoplay: AutoPlayMode;
  sellerUploadQuality: UploadQuality;
  privateAccount: boolean;
  followerVisibility: "everyone" | "me";
  messagePermission: PrivacyChoice;
  liveCommentPermission: PrivacyChoice;
  liveInvitePermission: PrivacyChoice;
  showOnlineStatus: boolean;
  accountSuggestions: boolean;
  showGiftActivity: boolean;
  notifications: { live: boolean; messages: boolean; orders: boolean; promotions: boolean; followedLives: boolean; liveReminder: boolean; comments: boolean; videoLikes: boolean; storyLikes: boolean; wallet: boolean; liveInvitations: boolean; videoReposts: boolean; followers: boolean; gifts: boolean; moshiNews: boolean; security: boolean; liveBellOnly: boolean; previewMessages: boolean; quietHours: boolean; quietStart: string; quietEnd: string; push: boolean; email: boolean; sms: boolean; sound: boolean; vibration: boolean; unreadBadge: boolean };
};

export const DEFAULT_MOSHI_SETTINGS: MoshiSettings = {
  theme: "light", accent: "moshi", textSize: "normal", reducedMotion: false, language: "fr",
  playbackQuality: "auto", mobileQuality: "auto", wifiQuality: "auto", dataSaver: false,
  autoplay: "wifi", sellerUploadQuality: "auto", privateAccount: false, followerVisibility: "everyone",
  messagePermission: "everyone", liveCommentPermission: "everyone", liveInvitePermission: "everyone",
  showOnlineStatus: true, accountSuggestions: true, showGiftActivity: true,
  notifications: { live: true, messages: true, orders: true, promotions: false, followedLives: true, liveReminder: true, comments: true, videoLikes: true, storyLikes: true, wallet: true, liveInvitations: true, videoReposts: true, followers: true, gifts: true, moshiNews: false, security: true, liveBellOnly: false, previewMessages: true, quietHours: false, quietStart: "22:00", quietEnd: "07:00", push: true, email: true, sms: false, sound: true, vibration: true, unreadBadge: true },
};

const LOCAL_KEY = "moshi-settings-v1";
const QUEUE_KEY = "moshi-settings-queue-v1";

type SettingsContextValue = {
  settings: MoshiSettings;
  ready: boolean;
  saving: boolean;
  saved: boolean;
  error: string | null;
  updateSetting: <K extends keyof MoshiSettings>(key: K, value: MoshiSettings[K]) => Promise<void>;
  retrySave: () => Promise<void>;
};

const Context = createContext<SettingsContextValue | null>(null);

function readJson(key: string): Partial<MoshiSettings> | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) as Partial<MoshiSettings> : null;
  } catch { return null; }
}

function applySettings(settings: MoshiSettings) {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.accent = settings.accent;
  root.dataset.textSize = settings.textSize;
  root.dataset.reducedMotion = settings.reducedMotion ? "true" : "false";
  root.dataset.dataSaver = settings.dataSaver ? "true" : "false";
  root.dataset.videoAutoplay = settings.autoplay;
  root.dataset.videoQuality = settings.playbackQuality;
  root.dataset.mobileQuality = settings.mobileQuality;
  root.dataset.wifiQuality = settings.wifiQuality;
  root.dataset.sellerUploadQuality = settings.sellerUploadQuality;
  root.lang = settings.language;
}

export function MoshiSettingsProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [settings, setSettings] = useState<MoshiSettings>(DEFAULT_MOSHI_SETTINGS);
  const [userId, setUserId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<{ scheduled_for: string } | null>(null);

  const persist = useCallback(async (next: MoshiSettings, uid = userId) => {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    if (!navigator.onLine || !uid) {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
      return;
    }
    setSaving(true);
    setError(null);
    const { error: saveError } = await supabase.from("user_settings").upsert(
      { user_id: uid, settings: next, updated_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );
    setSaving(false);
    if (saveError) {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
      setError("Modification conservée sur cet appareil. Synchronisation en attente.");
      return;
    }
    window.localStorage.removeItem(QUEUE_KEY);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  }, [supabase, userId]);

  const retrySave = useCallback(async () => {
    const queued = readJson(QUEUE_KEY);
    if (!navigator.onLine) return;
    if (queued && userId) {
      const next = { ...DEFAULT_MOSHI_SETTINGS, ...queued } as MoshiSettings;
      await persist(next, userId);
      return;
    }
    if (!userId) {
      setError("Connecte-toi pour synchroniser tes réglages sur ton compte.");
      return;
    }
    setSaving(true);
    const { data, error: loadError } = await supabase
      .from("user_settings").select("settings").eq("user_id", userId).maybeSingle();
    setSaving(false);
    if (loadError) {
      setError("Impossible de recharger les réglages. Vérifie ta connexion puis réessaie.");
      return;
    }
    const nextSettings = { ...DEFAULT_MOSHI_SETTINGS, ...(data?.settings || {}) } as MoshiSettings;
    setSettings(nextSettings);
    applySettings(nextSettings);
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(nextSettings));
    setError(null);
  }, [persist, userId, supabase]);

  useEffect(() => {
    let active = true;
    (async () => {
      const local = readJson(LOCAL_KEY);
      const queued = readJson(QUEUE_KEY);
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      setUserId(user?.id ?? null);
      if (user) {
        const { data: deletion } = await supabase.from("account_deletion_requests").select("scheduled_for").eq("user_id", user.id).eq("status", "pending").order("requested_at", { ascending: false }).limit(1).maybeSingle();
        if (deletion?.scheduled_for) setPendingDeletion({ scheduled_for: deletion.scheduled_for });
      }
      let remote: Partial<MoshiSettings> = {};
      if (user) {
        const { data } = await supabase.from("user_settings").select("settings").eq("user_id", user.id).maybeSingle();
        if (data?.settings && typeof data.settings === "object") remote = data.settings as Partial<MoshiSettings>;
      }
      const next = {
        ...DEFAULT_MOSHI_SETTINGS,
        ...(local || {}),
        ...remote,
        ...(queued || {}),
        notifications: {
          ...DEFAULT_MOSHI_SETTINGS.notifications,
          ...(local?.notifications || {}),
          ...(remote.notifications || {}),
          ...(queued?.notifications || {}),
        },
      } as MoshiSettings;
      if (!queued && !local && Object.keys(remote).length === 0) next.language = "fr";
      setSettings(next);
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
      applySettings(next);
      setReady(true);
    })().catch((e) => {
      console.error("Chargement des réglages Moshi :", e);
      if (active) {
        setError("Impossible de charger les réglages depuis le compte. Les choix locaux restent disponibles.");
        const local = readJson(LOCAL_KEY);
        const next = { ...DEFAULT_MOSHI_SETTINGS, ...(local || {}) } as MoshiSettings;
        setSettings(next);
        applySettings(next);
        setReady(true);
      }
    });
    return () => { active = false; };
  }, [supabase]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      if (!uid) {
        setPendingDeletion(null);
        return;
      }
      // Différer les appels Supabase après le callback d’auth pour éviter
      // de bloquer le verrou interne de session.
      window.setTimeout(() => {
        const queued = readJson(QUEUE_KEY);
        if (queued && navigator.onLine) {
          const nextSettings = { ...DEFAULT_MOSHI_SETTINGS, ...queued } as MoshiSettings;
          void supabase.from("user_settings").upsert(
            { user_id: uid, settings: nextSettings, updated_at: new Date().toISOString() },
            { onConflict: "user_id" }
          ).then(({ error: queueError }) => {
            if (!queueError) {
              window.localStorage.removeItem(QUEUE_KEY);
              window.localStorage.setItem(LOCAL_KEY, JSON.stringify(nextSettings));
              setSettings(nextSettings);
              applySettings(nextSettings);
              setError(null);
              setSaved(true);
              window.setTimeout(() => setSaved(false), 2000);
            } else {
              setError("Les réglages restent enregistrés sur cet appareil. Réessaie la synchronisation.");
            }
          });
        }
        void supabase.from("account_deletion_requests")
          .select("scheduled_for").eq("user_id", uid).eq("status", "pending")
          .order("requested_at", { ascending: false }).limit(1).maybeSingle()
          .then(({ data }) => setPendingDeletion(data?.scheduled_for ? { scheduled_for: data.scheduled_for } : null));
      }, 0);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  async function restoreAccount() {
    const { error: restoreError } = await supabase.rpc("cancel_account_deletion");
    if (restoreError) {
      setError("Impossible de restaurer le compte. Réessaie.");
      return;
    }
    setPendingDeletion(null);
    window.location.reload();
  }

  async function continueDeletion() {
    await supabase.auth.signOut();
    setPendingDeletion(null);
    window.location.assign("/auth/login");
  }

  useEffect(() => {
    applySettings(settings);
  }, [settings]);

  useEffect(() => {
    const handleOnline = () => { void retrySave(); };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [retrySave]);

  const updateSetting = useCallback(async <K extends keyof MoshiSettings>(key: K, value: MoshiSettings[K]) => {
    const next = { ...settings, [key]: value } as MoshiSettings;
    setSettings(next);
    applySettings(next);
    await persist(next);
  }, [settings, persist]);

  const value = useMemo(() => ({ settings, ready, saving, saved, error, updateSetting, retrySave }), [settings, ready, saving, saved, error, updateSetting, retrySave]);

  return <MotionConfig reducedMotion={settings.reducedMotion ? "always" : "never"}>
    <Context.Provider value={value}>
      {children}
      {pendingDeletion && <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/55 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="restore-moshi-title">
        <div className="w-full max-w-md rounded-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-2xl">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-gray-200 sm:hidden" />
          <h2 id="restore-moshi-title" className="text-lg font-extrabold text-gray-900">Restaurer ton compte Moshi ?</h2>
          <p className="mt-2 text-sm leading-6 text-gray-600">Une demande de suppression est en cours. La suppression est prévue le {new Date(pendingDeletion.scheduled_for).toLocaleDateString("fr-FR")}. Tu peux encore restaurer ton compte avant cette date.</p>
          <button type="button" onClick={() => void restoreAccount()} className="moshi-gradient mt-5 w-full rounded-xl px-4 py-3 text-sm font-bold text-white">Restaurer mon compte</button>
          <button type="button" onClick={() => void continueDeletion()} className="mt-2 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold text-gray-600">Continuer la suppression</button>
        </div>
      </div>}
    </Context.Provider>
  </MotionConfig>;
}

export function useMoshiSettings() {
  const value = useContext(Context);
  if (!value) throw new Error("useMoshiSettings doit être utilisé dans MoshiSettingsProvider.");
  return value;
}
