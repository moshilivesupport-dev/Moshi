
"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  Users,
  X,
  UserMinus,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Video,
  Crown,
} from "lucide-react";
import LiveRoleBadge from "./LiveRoleBadge";

interface Props {
  liveId: string;
  currentUserId: string | null;
  isHost: boolean;
  isModerator?: boolean;
}

interface GuestProfile {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
}

interface Guest {
  invitationId: string;
  userId: string;
  profile: GuestProfile | null;
}

interface GuestsResponse {
  guests?: Guest[];
  error?: string;
  isHost?: boolean;
  isModerator?: boolean;
}

interface RoleResponse {
  isHost?: boolean;
  isModerator?: boolean;
  error?: string;
}

export default function LiveGuestManager({
  liveId,
  currentUserId,
  isHost: initialIsHost,
  isModerator: initialIsModerator = false,
}: Props) {
  const [serverIsHost, setServerIsHost] = useState(initialIsHost);
  const [serverIsModerator, setServerIsModerator] =
    useState(initialIsModerator);
  const [roleChecked, setRoleChecked] = useState(false);

  const isHost = initialIsHost || serverIsHost;
  const isModerator = initialIsModerator || serverIsModerator;
  const canManage = isHost || isModerator;

  const [isOpen, setIsOpen] = useState(false);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Le serveur confirme le rôle réel de l'utilisateur.
  useEffect(() => {
    if (!liveId || !currentUserId) {
      setRoleChecked(true);
      return;
    }

    const controller = new AbortController();

    async function checkRole() {
      try {
        const response = await fetch(
          `/api/live/moderators?liveId=${encodeURIComponent(liveId)}`,
          {
            method: "GET",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controller.signal,
          }
        );

        const result = (await response.json().catch(() => ({}))) as RoleResponse;

        if (!response.ok) {
          throw new Error(result.error || "Vérification du rôle impossible.");
        }

        if (!controller.signal.aborted) {
          setServerIsHost(result.isHost === true);
          setServerIsModerator(result.isModerator === true);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;

        console.error("Vérification du rôle live :", err);
      } finally {
        if (!controller.signal.aborted) {
          setRoleChecked(true);
        }
      }
    }

    void checkRole();

    return () => controller.abort();
  }, [liveId, currentUserId]);

  const loadGuests = useCallback(
    async (silent = false) => {
      if (!liveId || !currentUserId || !canManage) return;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const response = await fetch(
          `/api/live/guests?liveId=${encodeURIComponent(liveId)}`,
          {
            method: "GET",
            cache: "no-store",
            headers: {
              Accept: "application/json",
            },
          }
        );

        const result = (await response
          .json()
          .catch(() => ({}))) as GuestsResponse;

        if (!response.ok) {
          throw new Error(
            result.error || "Impossible de charger les invités."
          );
        }

        if (!Array.isArray(result.guests)) {
          throw new Error("Réponse invalide du serveur.");
        }

        // Le serveur reste la source d'autorité pour les rôles.
        setServerIsHost(result.isHost === true);
        setServerIsModerator(result.isModerator === true);
        setGuests(result.guests);
      } catch (err) {
        console.error("Chargement des invités :", err);

        setError(
          err instanceof Error
            ? err.message
            : "Impossible de charger les invités."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [liveId, currentUserId, canManage]
  );

  useEffect(() => {
    if (!isOpen || !canManage) return;

    void loadGuests();

    const interval = window.setInterval(() => {
      void loadGuests(true);
    }, 10000);

    return () => {
      window.clearInterval(interval);
    };
  }, [isOpen, canManage, loadGuests]);

  const removeGuest = async (guest: Guest) => {
    if (removingId || !canManage) return;

    const name =
      guest.profile?.full_name ||
      guest.profile?.username ||
      "cet invité";

    const confirmed = window.confirm(
      `Retirer ${name} de ce live pendant 30 minutes ?`
    );

    if (!confirmed) return;

    setRemovingId(guest.userId);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/livekit/kick", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          live_id: liveId,
          guest_id: guest.userId,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result?.error || "Impossible de retirer cet invité."
        );
      }

      setGuests((previous) =>
        previous.filter((item) => item.userId !== guest.userId)
      );

      setSuccess(
        result?.message ||
          `${name} a été retiré pour 30 minutes.`
      );
    } catch (err) {
      console.error("Retrait de l'invité :", err);

      setError(
        err instanceof Error
          ? err.message
          : "Erreur lors du retrait de l'invité."
      );

      void loadGuests(true);
    } finally {
      setRemovingId("");
    }
  };

  if (!currentUserId || !roleChecked || !canManage) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError("");
          setSuccess("");
          setIsOpen(true);
        }}
        className="fixed right-4 top-[46%] z-[80] flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-3 py-2.5 text-xs font-bold text-white shadow-xl backdrop-blur-xl"
        aria-label="Gérer les invités du live"
      >
        <Users size={17} className="text-pink-400" />

        Invités

        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-pink-500 px-1 text-[10px]">
          {guests.length}
        </span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[180] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setIsOpen(false)}
        >
          <section
            className="max-h-[82dvh] w-full max-w-md overflow-hidden rounded-t-[28px] border border-white/10 bg-[#160D25] sm:rounded-[28px]"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Users size={19} className="text-pink-400" />

                  <h2 className="text-lg font-extrabold text-white">
                    Invités du live
                  </h2>
                </div>

                <p className="mt-1 flex items-center gap-1.5 text-xs text-white/50">
                  {isHost ? (
                    <Crown size={12} className="text-yellow-300" />
                  ) : (
                    <ShieldCheck size={12} className="text-violet-300" />
                  )}

                  {isHost
                    ? "Gestion par l'hôte"
                    : "Gestion par le modérateur"}

                  {" · "}

                  {guests.length} invité(s)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadGuests(true)}
                  disabled={refreshing}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/70 disabled:opacity-40"
                  aria-label="Actualiser la liste"
                >
                  <RefreshCw
                    size={16}
                    className={refreshing ? "animate-spin" : ""}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white"
                  aria-label="Fermer"
                >
                  <X size={19} />
                </button>
              </div>
            </header>

            <div className="max-h-[calc(82dvh-76px)] overflow-y-auto p-4">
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

              {loading ? (
                <div className="flex justify-center py-10">
                  <Loader2
                    size={25}
                    className="animate-spin text-pink-400"
                  />
                </div>
              ) : guests.length === 0 ? (
                <div className="py-10 text-center">
                  <Video
                    size={34}
                    className="mx-auto text-white/25"
                  />

                  <p className="mt-3 text-sm font-semibold text-white/80">
                    Aucun invité pour le moment
                  </p>

                  <p className="mt-1 text-xs text-white/45">
                    Les personnes qui acceptent les invitations apparaîtront ici.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {guests.map((guest) => {
                    const name =
                      guest.profile?.full_name ||
                      guest.profile?.username ||
                      "Utilisateur Moshi";

                    return (
                      <div
                        key={guest.invitationId}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3"
                      >
                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white/10">
                          {guest.profile?.avatar_url ? (
                            <Image
                              src={guest.profile.avatar_url}
                              alt={name}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <span className="flex h-full items-center justify-center font-bold text-white">
                              {name.charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-bold text-white">
                              {name}
                            </p>

                            <LiveRoleBadge role="participant" compact />
                          </div>

                          {guest.profile?.username && (
                            <p className="truncate text-xs text-white/45">
                              @{guest.profile.username}
                            </p>
                          )}

                          <p className="mt-1 flex items-center gap-1 text-[10px] text-green-300">
                            <ShieldCheck size={12} />
                            Invitation acceptée
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void removeGuest(guest)}
                          disabled={!!removingId}
                          className="flex shrink-0 items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-2.5 text-xs font-bold text-red-300 disabled:opacity-40"
                        >
                          {removingId === guest.userId ? (
                            <Loader2
                              size={15}
                              className="animate-spin"
                            />
                          ) : (
                            <UserMinus size={15} />
                          )}

                          Retirer
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="mt-4 text-center text-[10px] leading-relaxed text-white/35">
                Le retrait déconnecte l'invité et bloque son retour pendant
                30 minutes.
              </p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
