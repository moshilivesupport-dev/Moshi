import type { SupabaseClient } from "@supabase/supabase-js";

export type CommentPermission = "everyone" | "followers" | "nobody";
export type LiveAudience = "everyone" | "followers";
export type LiveUserRef = { id: string; name: string };
export type LivePollOption = { id: string; text: string };
export type LivePoll = {
  id: string;
  question: string;
  options: LivePollOption[];
  status: "open" | "closed";
};
export type PinnedComment = {
  id: string;
  userId: string | null;
  name: string;
  text: string;
  avatar: string | null;
};

/** Tout ce qui est stocké dans lives.settings (jsonb). */
export type LiveSettings = {
  commentPermission: CommentPermission;
  bannedWords: string[];
  slowModeSeconds: number;
  muted: LiveUserRef[];
  blocked: LiveUserRef[];
  pinned: PinnedComment | null;
  poll: LivePoll | null;
  category: string | null;
  audience: LiveAudience;
  coverUrl: string | null;
  filterId: string;
  beauty: number;
};

export const LIVE_CATEGORIES = [
  "Discussion",
  "Musique",
  "Danse",
  "Jeux",
  "Mode & beauté",
  "Cuisine",
  "Sport",
  "Éducation",
  "Humour",
  "Shopping",
  "Autre",
] as const;

export const SLOW_MODE_OPTIONS = [0, 3, 5, 10, 30, 60] as const;
export const MAX_BANNED_WORDS = 50;

export const LIVE_FILTERS = [
  { id: "none", label: "Normal", css: "" },
  { id: "eclat", label: "Éclat", css: "brightness(1.12) contrast(1.05) saturate(1.2)" },
  { id: "chaud", label: "Chaud", css: "sepia(0.25) saturate(1.3) hue-rotate(-10deg)" },
  { id: "froid", label: "Froid", css: "saturate(1.1) hue-rotate(15deg) brightness(1.05)" },
  { id: "vintage", label: "Vintage", css: "sepia(0.5) contrast(1.1)" },
  { id: "noir", label: "Noir & blanc", css: "grayscale(1) contrast(1.1)" },
] as const;

export const DEFAULT_LIVE_SETTINGS: LiveSettings = {
  commentPermission: "everyone",
  bannedWords: [],
  slowModeSeconds: 0,
  muted: [],
  blocked: [],
  pinned: null,
  poll: null,
  category: null,
  audience: "everyone",
  coverUrl: null,
  filterId: "none",
  beauty: 0,
};

function str(value: unknown, max = 500): string | null {
  return typeof value === "string" ? value.slice(0, max) : null;
}

function userRefs(value: unknown): LiveUserRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const ref = item as Partial<LiveUserRef> | null;
    if (!ref || typeof ref.id !== "string") return [];
    return [{ id: ref.id, name: str(ref.name, 80) || "Spectateur" }];
  });
}

/** Lit lives.settings sans jamais planter, même si la colonne est vide ou absente. */
export function parseLiveSettings(raw: unknown): LiveSettings {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  const permission = source.commentPermission;
  const slow = Number(source.slowModeSeconds);

  let pinned: PinnedComment | null = null;
  const p = source.pinned as Partial<PinnedComment> | null | undefined;
  if (p && typeof p.id === "string" && typeof p.text === "string") {
    pinned = {
      id: p.id,
      userId: str(p.userId, 80),
      name: str(p.name, 80) || "Spectateur",
      text: p.text.slice(0, 500),
      avatar: str(p.avatar, 500),
    };
  }

  let poll: LivePoll | null = null;
  const q = source.poll as Partial<LivePoll> | null | undefined;
  if (q && typeof q.id === "string" && typeof q.question === "string" && Array.isArray(q.options)) {
    const options = q.options.flatMap((option) => {
      const o = option as Partial<LivePollOption> | null;
      return o && typeof o.id === "string" && typeof o.text === "string" ? [{ id: o.id, text: o.text.slice(0, 60) }] : [];
    });
    if (options.length >= 2) {
      poll = { id: q.id, question: q.question.slice(0, 120), options, status: q.status === "closed" ? "closed" : "open" };
    }
  }

  return {
    commentPermission: permission === "followers" || permission === "nobody" ? permission : "everyone",
    bannedWords: Array.isArray(source.bannedWords)
      ? source.bannedWords.filter((w): w is string => typeof w === "string" && w.trim().length > 0).slice(0, MAX_BANNED_WORDS)
      : [],
    slowModeSeconds: Number.isFinite(slow) && slow > 0 ? Math.min(600, Math.floor(slow)) : 0,
    muted: userRefs(source.muted),
    blocked: userRefs(source.blocked),
    pinned,
    poll,
    category: str(source.category, 60),
    audience: source.audience === "followers" ? "followers" : "everyone",
    coverUrl: str(source.coverUrl, 1000),
    filterId: str(source.filterId, 30) || "none",
    beauty: Math.max(0, Math.min(100, Number(source.beauty) || 0)),
  };
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export function findBannedWord(text: string, words: string[]): string | null {
  const haystack = normalize(text);
  return words.find((word) => word.trim() && haystack.includes(normalize(word.trim()))) ?? null;
}

/**
 * Renvoie la raison pour laquelle un commentaire est refusé, ou null s'il est permis.
 * Les mêmes règles sont appliquées côté base par le déclencheur SQL (voir supabase/live_tools_lot2.sql).
 */
export function getCommentBlockReason(args: {
  settings: LiveSettings;
  userId: string;
  isFollowing: boolean;
  isPrivileged: boolean;
  lastSentAt: number;
  content: string;
  now?: number;
}): string | null {
  const { settings, userId, isFollowing, isPrivileged, lastSentAt, content } = args;
  if (isPrivileged) return null;
  if (settings.blocked.some((u) => u.id === userId)) return "Tu as été bloqué de ce live.";
  if (settings.muted.some((u) => u.id === userId)) return "L’hôte a désactivé tes commentaires.";
  if (settings.commentPermission === "nobody") return "Les commentaires sont désactivés pour ce live.";
  if (settings.commentPermission === "followers" && !isFollowing) return "Seuls les abonnés peuvent commenter ce live.";

  if (settings.slowModeSeconds > 0 && content) {
    const waitMs = settings.slowModeSeconds * 1000 - ((args.now ?? Date.now()) - lastSentAt);
    if (waitMs > 0) return `Mode lent : attends encore ${Math.ceil(waitMs / 1000)} s.`;
  }

  if (content && findBannedWord(content, settings.bannedWords)) return "Ce commentaire contient un mot interdit.";
  return null;
}

/** CSS appliqué à l'aperçu caméra (filtre + lissage « beauté » approximatif). */
export function buildFilterCss(filterId: string, beauty: number): string {
  const base = LIVE_FILTERS.find((f) => f.id === filterId)?.css ?? "";
  const b = Math.max(0, Math.min(100, beauty));
  const smooth = b > 0 ? `blur(${(b * 0.012).toFixed(2)}px) brightness(${(1 + b * 0.0012).toFixed(3)}) contrast(${(1 - b * 0.0008).toFixed(3)})` : "";
  return [base, smooth].filter(Boolean).join(" ") || "none";
}

/** Écrit les réglages du live. Renvoie un message d'erreur, ou null si tout va bien. */
export async function saveLiveSettings(supabase: SupabaseClient, liveId: string, settings: LiveSettings): Promise<string | null> {
  const { error } = await supabase.from("lives").update({ settings }).eq("id", liveId);
  if (!error) return null;
  console.error("Enregistrement des réglages du live :", error);
  return /settings/i.test(error.message)
    ? "La colonne « settings » est introuvable. Exécute d’abord supabase/live_tools_lot2.sql."
    : error.message || "Impossible d’enregistrer les réglages.";
}

export async function uploadLiveCover(supabase: SupabaseClient, _userId: string, file: File): Promise<string> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) {
    throw new Error("Session invalide. Reconnecte-toi pour envoyer la couverture du live.");
  }

  const formData = new FormData();
  formData.set("file", file);
  formData.set("category", "live-covers");

  const response = await fetch("/api/media", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
    body: formData,
  });
  const result = await response.json().catch(() => null) as { url?: string; error?: string } | null;

  if (!response.ok || !result?.url) {
    throw new Error(result?.error || "Impossible d'envoyer la couverture du live vers Cloudflare R2.");
  }

  return result.url;
}

export type LiveSetupConfig = {
  category: string | null;
  audience: LiveAudience;
  filterId: string;
  beauty: number;
  cover: File | null;
  commentPermission: CommentPermission;
  slowModeSeconds: number;
  bannedWords: string[];
};

/** À appeler juste après la création du live (create_live_session) pour enregistrer le choix de l'écran de préparation. */
export async function applyLiveSetup(supabase: SupabaseClient, liveId: string, hostId: string, config: LiveSetupConfig): Promise<string | null> {
  let coverUrl: string | null = null;
  if (config.cover) {
    try {
      coverUrl = await uploadLiveCover(supabase, hostId, config.cover);
    } catch (error) {
      console.error("Téléversement de la couverture :", error);
    }
  }
  return saveLiveSettings(supabase, liveId, {
    ...DEFAULT_LIVE_SETTINGS,
    category: config.category,
    audience: config.audience,
    filterId: config.filterId,
    beauty: config.beauty,
    coverUrl,
    commentPermission: config.commentPermission,
    slowModeSeconds: config.slowModeSeconds,
    bannedWords: config.bannedWords,
  });
}
