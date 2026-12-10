
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Activity,
  CheckCheck,
  Heart,
  MessageCircle,
  UserPlus,
  Radio,
  Info,
  ShoppingBag,
  Store,
  Gift,
  Repeat2,
  CalendarClock,
  Coins,
  Megaphone,
  Swords,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Actor = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type NotificationItem = {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  title: string;
  body: string;
  target_url: string | null;
  read_at: string | null;
  created_at: string;
  actor?: Actor | null;
};

function getIcon(type: string) {
  switch (type) {
    case "follow":
      return UserPlus;
    case "like":
      return Heart;
    case "comment":
      return MessageCircle;
    case "story_like":
    case "comment_like":
      return Heart;
    case "message":
      return MessageCircle;
    case "order":
      return ShoppingBag;
    case "seller_application":
      return Store;
    case "gift":
      return Gift;
    case "video_repost":
      return Repeat2;
    case "scheduled_live":
      return CalendarClock;
    case "coin_topup":
    case "coin_topup_refund":
      return Coins;
    case "video_promotion":
      return Megaphone;
    case "live_match_invitation":
      return Swords;
    case "live":
    case "live_guest_invitation":
      return Radio;
    default:
      return Info;
  }
}

function timeAgo(date: string) {
  const seconds = Math.max(
    0,
    Math.floor((Date.now() - new Date(date).getTime()) / 1000)
  );

  if (seconds < 60) return "À l’instant";
  if (seconds < 3600) return `Il y a ${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `Il y a ${Math.floor(seconds / 3600)} h`;
  if (seconds < 604800) return `Il y a ${Math.floor(seconds / 86400)} j`;

  return new Date(date).toLocaleDateString("fr-FR");
}

export default function NotificationsPage() {
  // Un seul client stable pendant toute la durée de vie du composant.
  const supabase = useMemo(() => createClient(), []);

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const authUserIdRef = useRef<string | null>(null);

  const loadNotifications = useCallback(
    async (uid: string, options: { append?: boolean; before?: string } = {}) => {
      const { append = false, before } = options;
      let query = supabase
        .from("notifications")
        .select(`
          id,
          user_id,
          actor_id,
          type,
          title,
          body,
          target_url,
          read_at,
          created_at
        `)
        .eq("user_id", uid);
      if (before) query = query.lt("created_at", before);
      const { data, error: queryError } = await query
        .order("created_at", { ascending: false })
        .limit(100);

      if (queryError) {
        console.error("Chargement notifications impossible :", queryError);
        setItems([]);
        setError("Impossible de charger tes notifications");
        return;
      }

      const notifications = (data || []) as NotificationItem[];
      const { count: unreadTotal, error: unreadError } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .is("read_at", null);
      if (unreadError) {
        console.warn("Compteur des notifications non lues indisponible :", unreadError);
      } else {
        setUnreadCount(unreadTotal ?? 0);
      }

      const actorIds = Array.from(
        new Set(
          notifications
            .map((item) => item.actor_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      let actors: Actor[] = [];

      if (actorIds.length > 0) {
        const { data: profiles, error: profileError } = await supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url")
          .in("id", actorIds);

        if (profileError) {
          console.warn("Profils des auteurs de notifications temporairement indisponibles :", profileError);
        }
        actors = (profiles || []) as Actor[];
      }

      const actorMap = new Map(
        actors.map((actor) => [actor.id, actor])
      );

      const hydrated = notifications.map((item) => ({
        ...item,
        actor: item.actor_id ? actorMap.get(item.actor_id) || null : null,
      }));
      setItems((current) => {
        if (!append) return hydrated;
        const known = new Set(current.map((item) => item.id));
        return [...current, ...hydrated.filter((item) => !known.has(item.id))];
      });
      setHasMore(notifications.length === 100);
      setError("");
    },
    [supabase]
  );

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function initialize() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError("Connecte-toi pour consulter tes notifications.");
        setLoading(false);
        return;
      }

      const uid = user.id;
      authUserIdRef.current = uid;
      setUserId(uid);
      setError("");

      await loadNotifications(uid);

      if (!active) return;

      channel = supabase
        .channel(`notifications-${uid}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${uid}`,
          },
          () => {
            void loadNotifications(uid);
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.error(
              "Erreur de synchronisation des notifications."
            );
          }
        });

      setLoading(false);
    }

    void initialize();

    // Garde la page synchronisée avec les changements de session (connexion,
    // déconnexion ou changement de compte) sans attendre un rechargement.
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id ?? null;
      if (nextUserId === authUserIdRef.current) return;
      authUserIdRef.current = nextUserId;
      setUserId(nextUserId);
      setItems([]);
      setUnreadCount(0);
      if (!nextUserId) {
        setLoading(false);
        setError("Connecte-toi pour consulter tes notifications.");
        return;
      }
      setLoading(true);
      setError("");
      // Évite de lancer une requête Supabase dans le callback Auth.
      window.setTimeout(() => {
        if (active) void loadNotifications(nextUserId).finally(() => setLoading(false));
      }, 0);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [supabase, loadNotifications]);

  // Rechargement de secours : les notifications restent à jour même si Realtime
  // est momentanément déconnecté ou si l'application revient au premier plan.
  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void loadNotifications(userId);
    };
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [userId, loadNotifications]);

  async function markAsRead(id: string) {
    if (!userId) return;

    const previous = items;
    const wasUnread = previous.some((item) => item.id === id && !item.read_at);
    const readAt = new Date().toISOString();

    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, read_at: readAt } : item
      )
    );
    if (wasUnread) setUnreadCount((count) => Math.max(0, count - 1));

    const { data, error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("id", id)
      .eq("user_id", userId)
      .is("read_at", null)
      .select("id")
      .maybeSingle();

    if (updateError || !data) {
      setItems(previous);
      if (wasUnread) setUnreadCount((count) => count + 1);
      console.error("Marquage notification comme lue impossible :", updateError ?? "Aucune ligne mise à jour");
      setError("Impossible de marquer cette notification comme lue.");
      return;
    }
    setError("");
  }

  async function markAllAsRead() {
    if (!userId || unreadCount === 0) return;

    const previous = items;
    const previousUnreadCount = unreadCount;
    const readAt = new Date().toISOString();

    setItems((current) =>
      current.map((item) => ({
        ...item,
        read_at: item.read_at ?? readAt,
      }))
    );
    setUnreadCount(0);

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("user_id", userId)
      .is("read_at", null);

    if (updateError) {
      setItems(previous);
      setUnreadCount(previousUnreadCount);
      console.error("Marquage global des notifications impossible :", updateError);
      setError("Impossible de tout marquer comme lu.");
      return;
    }
    setError("");
    await loadNotifications(userId);
  }

  function getNotificationLink(item: NotificationItem) {
    if (item.target_url?.startsWith("/")) {
      return item.target_url;
    }

    if (item.actor_id) {
      return `/profile/${item.actor_id}`;
    }

    return null;
  }

  return (
    <main className="moshi-notifications min-h-[100dvh] bg-gradient-to-b from-[#FFF4FA] via-[#F8F5FF] to-[#F2F8FF] pb-[calc(140px+env(safe-area-inset-bottom))] text-[#211B3A]">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E9DDF7] bg-gradient-to-r from-[#FFF0F7]/95 via-[#F5EEFF]/95 to-[#EDF6FF]/95 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-4 text-[#211B3A] shadow-[0_4px_18px_rgba(91,65,140,0.08)] backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Link
            href="/messages"
            aria-label="Retour à la messagerie"
            className="rounded-full bg-white/80 p-2 text-[#55417E] shadow-sm ring-1 ring-[#E8DDF6] transition hover:bg-white"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>

          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-[#211B3A]">
              Activités
            </h1>

            <p className="text-xs font-medium text-[#655A7D]">
              {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={markAllAsRead}
          disabled={unreadCount === 0}
          className="flex items-center gap-1.5 rounded-full border border-[#E4D5F7] bg-white/85 px-3 py-2 text-xs font-bold text-[#6844B8] shadow-sm transition hover:bg-white disabled:opacity-40"
        >
          <CheckCheck className="h-4 w-4" />
          Tout lire
        </button>
      </header>

      <div className="sticky top-[64px] z-10 flex border-b border-[#E8DFF2] bg-white/95 px-4 shadow-[0_3px_12px_rgba(75,55,110,0.05)] backdrop-blur-lg">
        <Link href="/messages" className="relative flex-1 py-3 text-center text-sm font-bold text-[#625A73] transition-colors hover:text-[#6844B8]">
          Messages
        </Link>
        <Link href="/notifications" aria-current="page" className="relative flex-1 py-3 text-center text-sm font-extrabold text-[#5B35A5]">
          Activités
          <span className="absolute inset-x-5 bottom-0 h-[3px] rounded-full bg-gradient-to-r from-[#F45AA5] via-[#9865E8] to-[#4FA3F7]" />
        </Link>
      </div>

      <section className="mx-auto max-w-xl space-y-3 px-4 py-4">
        {error && (
          <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
            <p>{error === "Connecte-toi pour consulter tes notifications." ? error : "Impossible de charger tes notifications"}</p>
            <button type="button" onClick={() => userId ? void loadNotifications(userId) : window.location.reload()} className="mt-2 text-xs font-bold underline">Réessayer</button>
          </div>
        )}

        {loading ? (
          <div className="space-y-3 py-2">{[1,2,3,4,5].map(n => <div key={n} className="h-[76px] animate-pulse rounded-2xl bg-white" />)}</div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-24 text-center">
            <div className="mb-4 rounded-full bg-gradient-to-br from-[#FFE1EF] via-[#EDE2FF] to-[#DDEEFF] p-5 ring-1 ring-white shadow-sm">
              <Activity className="h-8 w-8 text-[#7548C7]" />
            </div>

            <h2 className="font-extrabold text-[#211B3A]">
              Aucune notification
            </h2>

            <p className="mt-1 text-sm text-[#625A73]">
              Tes nouvelles notifications apparaîtront ici.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((item) => {
              const Icon = getIcon(item.type);

              const actorName = item.actor?.username
                ? `@${item.actor.username}`
                : item.actor?.full_name || "Un utilisateur";

              const content = (
                <div
                  className={`flex items-start gap-3 rounded-2xl border p-4 shadow-[0_4px_16px_rgba(67,49,105,0.06)] transition ${
                    item.read_at
                      ? "border-[#E8E2F0] bg-white"
                      : "border-[#DCCBF4] bg-gradient-to-r from-[#FFF5FA] via-[#F8F3FF] to-[#F1F8FF]"
                  }`}
                >
                  <div className="relative shrink-0">
                    {item.actor?.avatar_url ? (
                      <img
                        src={item.actor.avatar_url}
                        alt=""
                        className="h-11 w-11 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#FFE1EF] via-[#EDE2FF] to-[#DDEEFF] ring-1 ring-white">
                        <Icon className="h-5 w-5 text-[#7548C7]" />
                      </div>
                    )}

                    <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-white bg-gradient-to-br from-[#F45AA5] via-[#9865E8] to-[#4FA3F7] p-1">
                      <Icon className="h-3 w-3 text-white" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold leading-snug text-[#211B3A]">
                      {item.title || "Nouvelle notification"}
                    </p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[#403852]">
                      {item.body || (item.actor_id
                        ? actorName + " a interagi avec toi."
                        : "Tu as une nouvelle notification.")}
                    </p>

                    <p className="mt-1 text-xs font-medium text-[#716780]">
                      {timeAgo(item.created_at)}
                    </p>
                  </div>

                  {!item.read_at && (
                    <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-gradient-to-br from-[#F45AA5] via-[#9865E8] to-[#4FA3F7] ring-2 ring-white" />
                  )}
                </div>
              );

              const href = getNotificationLink(item);

              return (
                <div key={item.id}>
                  {href ? (
                    <Link
                      href={href}
                      onClick={() => {
                        if (!item.read_at) {
                          void markAsRead(item.id);
                        }
                      }}
                    >
                      {content}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!item.read_at) {
                          void markAsRead(item.id);
                        }
                      }}
                      className="block w-full text-left"
                    >
                      {content}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!loading && items.length > 0 && hasMore && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={async () => {
              const oldest = items[items.length - 1]?.created_at;
              if (!userId || !oldest) return;
              setLoadingMore(true);
              await loadNotifications(userId, { append: true, before: oldest });
              setLoadingMore(false);
            }}
            className="w-full rounded-xl border border-[#DCCBF4] bg-white px-4 py-3 text-sm font-bold text-[#6844B8] shadow-sm transition hover:bg-[#FBF8FF] disabled:opacity-50"
          >
            {loadingMore ? "Chargement…" : "Voir les notifications précédentes"}
          </button>
        )}
      </section>
    </main>
  );
}
