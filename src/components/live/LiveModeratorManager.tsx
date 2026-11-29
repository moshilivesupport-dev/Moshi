"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ShieldCheck,
  Crown,
  Search,
  UserPlus,
  UserMinus,
  Loader2,
  X,
  RefreshCw,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import LiveRoleBadge from "./LiveRoleBadge";

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type Moderator = {
  id: string;
  moderator_id: string;
  created_at: string;
  profile: Profile | null;
};

type Props = {
  liveId: string;
  currentUserId: string | null;
  isHost: boolean;
};

export default function LiveModeratorManager({
  liveId,
  currentUserId,
  isHost,
}: Props) {
  const supabase = useMemo(() => createClient(), []);

  const [open, setOpen] = useState(false);
  const [moderators, setModerators] = useState<Moderator[]>([]);
  const [results, setResults] = useState<Profile[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadModerators = useCallback(async () => {
    if (!liveId || !isHost) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/live/moderators?liveId=${encodeURIComponent(liveId)}`,
        {
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || "Chargement impossible."
        );
      }

      setModerators(
        Array.isArray(data.moderators)
          ? data.moderators
          : []
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Erreur serveur."
      );
    } finally {
      setLoading(false);
    }
  }, [liveId, isHost]);

  useEffect(() => {
    if (open) {
      void loadModerators();
    }
  }, [open, loadModerators]);

  const searchUsers = async () => {
    const term = search.trim();

    if (term.length < 2) {
      setResults([]);
      setError("Saisis au moins deux caractères.");
      return;
    }

    setLoading(true);
    setError("");
    setResults([]);

    try {
      const [byUsername, byName] = await Promise.all([
        supabase
          .from("profiles")
          .select("id,username,full_name,avatar_url")
          .ilike("username", `%${term}%`)
          .limit(8),

        supabase
          .from("profiles")
          .select("id,username,full_name,avatar_url")
          .ilike("full_name", `%${term}%`)
          .limit(8),
      ]);

      if (byUsername.error) throw byUsername.error;
      if (byName.error) throw byName.error;

      const combined = [
        ...(byUsername.data || []),
        ...(byName.data || []),
      ] as Profile[];

      const existingIds = new Set(
        moderators.map((moderator) => moderator.moderator_id)
      );

      const unique = Array.from(
        new Map(
          combined.map((profile) => [profile.id, profile])
        ).values()
      ).filter(
        (profile) =>
          profile.id !== currentUserId &&
          !existingIds.has(profile.id)
      );

      setResults(unique);

      if (unique.length === 0) {
        setError("Aucun utilisateur disponible.");
      }
    } catch (e) {
      console.error("Recherche utilisateur :", e);

      setError(
        e instanceof Error
          ? e.message
          : "Recherche impossible."
      );
    } finally {
      setLoading(false);
    }
  };

  const appoint = async (user: Profile) => {
    if (saving) return;

    setSaving(user.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/live/moderators", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          liveId,
          moderatorId: user.id,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || "Nomination impossible."
        );
      }

      setSuccess(
        `${
          user.full_name ||
          user.username ||
          "Utilisateur"
        } est maintenant modérateur.`
      );

      setResults((previous) =>
        previous.filter((profile) => profile.id !== user.id)
      );

      await loadModerators();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Erreur serveur."
      );
    } finally {
      setSaving("");
    }
  };

  const remove = async (moderator: Moderator) => {
    if (saving) return;

    const name =
      moderator.profile?.full_name ||
      moderator.profile?.username ||
      "ce modérateur";

    if (!window.confirm(`Retirer ${name} de son rôle ?`)) {
      return;
    }

    setSaving(moderator.moderator_id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/live/moderators", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          liveId,
          moderatorId: moderator.moderator_id,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || "Retrait impossible."
        );
      }

      setSuccess(`${name} n'est plus modérateur.`);
      await loadModerators();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Erreur serveur."
      );
    } finally {
      setSaving("");
    }
  };

  if (!currentUserId || !isHost) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setSuccess("");
          setOpen(true);
        }}
        className="fixed right-4 top-[53%] z-[80] flex items-center gap-2 rounded-full border border-violet-400/30 bg-[#160D25]/95 px-4 py-3 text-xs font-bold text-white shadow-xl backdrop-blur-xl"
      >
        <ShieldCheck
          size={17}
          className="text-violet-300"
        />

        Modérateurs

        <span className="rounded-full bg-violet-500/20 px-2 py-1">
          {moderators.length}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[210] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <section
            className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#160D25] p-5 text-white sm:rounded-3xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Crown
                    className="text-yellow-300"
                    size={20}
                  />
                  Gestion des modérateurs
                </h2>

                <p className="mt-1 text-xs text-white/50">
                  Seul l'hôte peut modifier les rôles.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full bg-white/10 p-2"
                aria-label="Fermer"
              >
                <X size={19} />
              </button>
            </header>

            {error && (
              <p className="mb-3 rounded-xl bg-red-500/10 p-3 text-xs text-red-300">
                {error}
              </p>
            )}

            {success && (
              <p className="mb-3 rounded-xl bg-green-500/10 p-3 text-xs text-green-300">
                {success}
              </p>
            )}

            <div className="mb-5">
              <h3 className="mb-3 text-sm font-bold">
                Modérateurs actuels ({moderators.length})
              </h3>

              {loading && moderators.length === 0 ? (
                <Loader2 className="mx-auto animate-spin" />
              ) : moderators.length === 0 ? (
                <p className="rounded-xl bg-white/5 p-4 text-center text-xs text-white/50">
                  Aucun modérateur nommé.
                </p>
              ) : (
                <div className="space-y-2">
                  {moderators.map((moderator) => {
                    const name =
                      moderator.profile?.full_name ||
                      moderator.profile?.username ||
                      "Utilisateur Moshi";

                    return (
                      <div
                        key={moderator.id}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">
                            {name}
                          </p>

                          <LiveRoleBadge role="moderator" />
                        </div>

                        <button
                          type="button"
                          disabled={!!saving}
                          onClick={() => void remove(moderator)}
                          className="flex items-center gap-1 rounded-full bg-red-500/15 px-3 py-2 text-xs text-red-300 disabled:opacity-40"
                        >
                          {saving === moderator.moderator_id ? (
                            <Loader2
                              size={14}
                              className="animate-spin"
                            />
                          ) : (
                            <UserMinus size={14} />
                          )}

                          Retirer
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-white/10 pt-5">
              <h3 className="mb-3 text-sm font-bold">
                Nommer un modérateur
              </h3>

              <div className="flex gap-2">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      void searchUsers();
                    }
                  }}
                  placeholder="Nom ou nom d'utilisateur"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-sm outline-none"
                />

                <button
                  type="button"
                  onClick={() => void searchUsers()}
                  disabled={loading}
                  className="rounded-xl bg-violet-600 px-4 disabled:opacity-40"
                  aria-label="Rechercher"
                >
                  {loading ? (
                    <Loader2
                      size={17}
                      className="animate-spin"
                    />
                  ) : (
                    <Search size={17} />
                  )}
                </button>
              </div>

              <div className="mt-3 space-y-2">
                {results.map((user) => (
                  <div
                    key={user.id}
                    className="flex items-center gap-3 rounded-xl bg-white/5 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {user.full_name ||
                          user.username ||
                          "Utilisateur"}
                      </p>

                      {user.username && (
                        <p className="text-xs text-white/45">
                          @{user.username}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!!saving}
                      onClick={() => void appoint(user)}
                      className="flex items-center gap-1 rounded-full bg-violet-600 px-3 py-2 text-xs font-bold disabled:opacity-40"
                    >
                      {saving === user.id ? (
                        <Loader2
                          size={14}
                          className="animate-spin"
                        />
                      ) : (
                        <UserPlus size={14} />
                      )}

                      Nommer
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadModerators()}
              disabled={loading}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-white/10 py-3 text-xs font-bold disabled:opacity-40"
            >
              <RefreshCw
                size={15}
                className={loading ? "animate-spin" : ""}
              />
              Actualiser
            </button>
          </section>
        </div>
      )}
    </>
  );
}