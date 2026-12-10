
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Edit3,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import StoriesBar from "@/components/home/StoriesBar";
import MoshiAppHeader from "@/components/layout/MoshiAppHeader";
import SellerBadge from "@/components/ui/SellerBadge";

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  seller_status?: string | null;
};

type Conversation = {
  id: string;
  updated_at: string;
  otherUser: Profile;
  lastMessage: string;
  unread: number;
};

export default function MessagesPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"Tous" | "Non lus">("Tous");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [username, setUsername] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    const refresh = async (userId: string) => {
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null);
      if (!error && active) setUnreadNotificationCount(count ?? 0);
    };
    const initialize = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { setUnreadNotificationCount(0); return; }
      await refresh(user.id);
      if (!active) return;
      channel = supabase
        .channel("messages-notification-count-" + user.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + user.id }, () => void refresh(user.id))
        .subscribe();
    };
    void initialize();
    const interval = window.setInterval(() => {
      void supabase.auth.getUser().then(({ data: { user } }) => { if (user) void refresh(user.id); });
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase]);

  const loadConversations = useCallback(async () => {
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        router.push("/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: memberships, error: membershipError } =
        await supabase
          .from("conversation_members")
          .select("conversation_id")
          .eq("user_id", user.id);

      if (membershipError) throw membershipError;

      const conversationIds = [
        ...new Set(
          (memberships ?? []).map((item) => item.conversation_id)
        ),
      ];

      if (conversationIds.length === 0) {
        setConversations([]);
        return;
      }

      const [
        membersResult,
        conversationsResult,
        messagesResult,
      ] = await Promise.all([
        supabase
          .from("conversation_members")
          .select("conversation_id,user_id")
          .in("conversation_id", conversationIds),

        supabase
          .from("conversations")
          .select("id,updated_at")
          .in("id", conversationIds)
          .order("updated_at", { ascending: false }),

        supabase
          .from("messages")
          .select(
            "id,conversation_id,sender_id,receiver_id,content,read,created_at,message_type"
          )
          .in("conversation_id", conversationIds)
          .order("created_at", { ascending: false })
          .limit(500),
      ]);

      if (membersResult.error) throw membersResult.error;
      if (conversationsResult.error) throw conversationsResult.error;
      if (messagesResult.error) throw messagesResult.error;

      const members = membersResult.data ?? [];
      const messageRows = messagesResult.data ?? [];
      const conversationRows = conversationsResult.data ?? [];

      const otherUserIds = [
        ...new Set(
          members
            .filter((member) => member.user_id !== user.id)
            .map((member) => member.user_id)
        ),
      ];

      let profiles: Profile[] = [];

      if (otherUserIds.length > 0) {
        const { data, error: profilesError } = await supabase
          .from("profiles")
          .select("id,username,full_name,avatar_url,seller_status")
          .in("id", otherUserIds);

        if (profilesError) throw profilesError;

        profiles = (data ?? []) as Profile[];
      }

      const profileMap = new Map(
        profiles.map((profile) => [profile.id, profile])
      );

      const latestMessageByConversation = new Map<
        string,
        (typeof messageRows)[number]
      >();

      const unreadByConversation = new Map<string, number>();

      for (const message of messageRows) {
        if (!latestMessageByConversation.has(message.conversation_id)) {
          latestMessageByConversation.set(
            message.conversation_id,
            message
          );
        }

        if (
          message.receiver_id === user.id &&
          message.read !== true
        ) {
          unreadByConversation.set(
            message.conversation_id,
            (unreadByConversation.get(message.conversation_id) ?? 0) + 1
          );
        }
      }

      const result: Conversation[] = conversationRows.map((conv) => {
        const otherMember = members.find(
          (member) =>
            member.conversation_id === conv.id &&
            member.user_id !== user.id
        );

        const otherId = otherMember?.user_id ?? "";

        const otherUser =
          profileMap.get(otherId) ?? {
            id: otherId,
            username: "Utilisateur",
            full_name: "Utilisateur",
            avatar_url: null,
          };

        const latest = latestMessageByConversation.get(conv.id);

        return {
          id: conv.id,
          updated_at: conv.updated_at,
          otherUser,
          lastMessage:
            latest?.message_type === "video"
              ? "🎬 Vidéo partagée"
              : latest?.content || "Nouvelle conversation",
          unread: unreadByConversation.get(conv.id) ?? 0,
        };
      });

      setConversations(result);
    } catch (err) {
      console.error("Chargement messagerie :", err);
      setError("Impossible de charger les conversations.");
    }
  }, [router, supabase]);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function initialize() {
      setLoading(true);

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.push("/login");
          return;
        }

        if (!active) return;

        setCurrentUserId(user.id);

        await loadConversations();

        if (!active) return;

        channel = supabase
          .channel(`messages-list-${user.id}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "messages",
            },
            () => {
              if (active) void loadConversations();
            }
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "conversation_members",
              filter: `user_id=eq.${user.id}`,
            },
            () => {
              if (active) void loadConversations();
            }
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "conversations",
            },
            () => {
              if (active) void loadConversations();
            }
          )
          .subscribe();
      } catch (err) {
        console.error("Initialisation messagerie :", err);

        if (active) {
          setError("Impossible d'ouvrir la messagerie.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();

    return () => {
      active = false;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadConversations, router, supabase]);

  async function startConversation() {
    const normalizedUsername = username.trim().replace(/^@/, "");

    if (!normalizedUsername || creating) return;

    setCreating(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour continuer.");

      const { data: target, error: targetError } = await supabase
        .from("profiles")
        .select("id")
        .eq("username", normalizedUsername)
        .maybeSingle();

      if (targetError) throw targetError;

      if (!target) {
        throw new Error("Aucun utilisateur trouvé avec ce pseudo.");
      }

      if (target.id === user.id) {
        throw new Error(
          "Tu ne peux pas démarrer une conversation avec toi-même."
        );
      }

      // Cherche d'abord une conversation existante entre ces deux personnes.
      const { data: myMemberships, error: myMembershipError } =
        await supabase
          .from("conversation_members")
          .select("conversation_id")
          .eq("user_id", user.id);

      if (myMembershipError) throw myMembershipError;

      const myConversationIds = (myMemberships ?? []).map(
        (item) => item.conversation_id
      );

      if (myConversationIds.length > 0) {
        const { data: targetMemberships, error: targetMembershipError } =
          await supabase
            .from("conversation_members")
            .select("conversation_id")
            .eq("user_id", target.id)
            .in("conversation_id", myConversationIds);

        if (targetMembershipError) throw targetMembershipError;

        const existingConversation = targetMemberships?.[0];

        if (existingConversation) {
          setShowNewMessage(false);
          setUsername("");
          router.push(`/messages/${existingConversation.conversation_id}`);
          return;
        }
      }

      const { data: conversationId, error: rpcError } =
        await supabase.rpc("create_conversation", {
          participant_ids: [user.id, target.id],
        });

      if (rpcError) throw rpcError;

      if (!conversationId) {
        throw new Error("La conversation n'a pas été créée.");
      }

      setShowNewMessage(false);
      setUsername("");

      router.push(`/messages/${conversationId}`);
    } catch (err) {
      console.error("Création conversation :", err);

      setError(
        err instanceof Error
          ? err.message
          : "Erreur lors de la création de la conversation."
      );
    } finally {
      setCreating(false);
    }
  }

  const filtered = conversations.filter((conv) => {
    const name =
      conv.otherUser.full_name ||
      conv.otherUser.username ||
      "";

    return name.toLowerCase().includes(search.toLowerCase()) && (activeFilter === "Tous" || conv.unread > 0);
  });

  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-[calc(140px+env(safe-area-inset-bottom))]">
      <MoshiAppHeader
        actions={<>
          <button
            type="button"
            onClick={() => searchInputRef.current?.focus()}
            aria-label="Rechercher une conversation"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700"
          ><Search className="h-5 w-5" /></button>
          <button
            type="button"
            onClick={() => setShowNewMessage((value) => !value)}
            aria-label="Nouvelle conversation"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-moshi-purple"
          ><Edit3 className="h-5 w-5" /></button>
          <button
            type="button"
            onClick={() => void loadConversations()}
            aria-label="Actualiser"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-500"
          ><RefreshCw className="h-4 w-4" /></button>
        </>}
      >
        <div className="mt-3 relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            ref={searchInputRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher une conversation..."
            className="w-full rounded-2xl border border-gray-100 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-purple-200 focus:bg-white"
          />
        </div>
      </MoshiAppHeader>

      <div className="sticky top-0 z-20 flex border-b border-gray-100 bg-white px-4 pt-2">
        <Link href="/messages" aria-current="page" className="relative flex-1 py-3 text-center text-sm font-extrabold text-gray-900">
          Messages
          <span className="absolute inset-x-5 bottom-0 h-[3px] rounded-full moshi-gradient" />
        </Link>
        <Link href="/notifications" className="relative flex flex-1 items-center justify-center gap-2 py-3 text-sm font-semibold text-gray-500 transition hover:text-gray-900">
          Activités
          {unreadNotificationCount > 0 && (
            <span className="flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#FF2D55] px-1.5 text-[10px] font-extrabold leading-none text-white">
              {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
            </span>
          )}
        </Link>
      </div>

      <div className="bg-white border-b border-gray-100 px-4 py-3">
        <StoriesBar />
      </div>

      {showNewMessage && (
        <section className="p-4 bg-white border-b space-y-3">
          <h2 className="font-semibold">
            Nouvelle conversation
          </h2>

          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Pseudo du destinataire"
            maxLength={50}
            className="w-full p-3 rounded-xl bg-gray-100 outline-none"
          />

          <button
            type="button"
            onClick={() => void startConversation()}
            disabled={creating || !username.trim()}
            className="w-full rounded-xl bg-moshi-purple text-white font-semibold py-3 disabled:opacity-50"
          >
            {creating ? "Création..." : "Démarrer la conversation"}
          </button>
        </section>
      )}

      {error && (
        <div role="alert" className="mx-4 mt-4 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          <p>{error}</p>
          <button type="button" onClick={() => void loadConversations()} className="mt-2 text-xs font-bold underline">Réessayer</button>
        </div>
      )}

      <section className="mx-auto max-w-xl space-y-3 px-4 py-4">
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {(["Tous", "Non lus"] as const).map(tab => <button key={tab} type="button" onClick={() => setActiveFilter(tab)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold ${activeFilter === tab ? "moshi-gradient text-white" : "bg-white text-gray-500"}`}>{tab}</button>)}
          <span className="shrink-0 rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-300">Commandes</span>
          <span className="shrink-0 rounded-full bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-300">Demandes</span>
        </div>
        {loading ? (
          <div className="space-y-3 py-2">{[1,2,3,4].map(n => <div key={n} className="h-[76px] animate-pulse rounded-2xl bg-white" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <MessageCircle className="w-12 h-12 text-gray-300" />

            <p className="text-sm text-gray-500 text-center">
              {search
                ? "Aucune conversation ne correspond à cette recherche."
                : "Aucune conversation pour le moment."}
            </p>

            <button
              type="button"
              onClick={() => setShowNewMessage(true)}
              className="text-sm font-semibold text-moshi-purple"
            >
              Envoyer un premier message
            </button>
          </div>
        ) : (
          filtered.map((conv) => {
            const name =
              conv.otherUser.full_name ||
              conv.otherUser.username ||
              "Utilisateur";

            return (
              <Link
                key={conv.id}
                href={`/messages/${conv.id}`}
                className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm transition active:scale-[0.99]"
              >
                <div className="h-14 w-14 shrink-0 rounded-full bg-gradient-to-br from-[#FF8FB1] via-[#9D7BEA] to-[#60A5FA] p-[2px]"><div className="h-full w-full overflow-hidden rounded-full border-2 border-white bg-gray-100">
                  {conv.otherUser.avatar_url ? (
                    <Image
                      src={conv.otherUser.avatar_url}
                      alt={name}
                      width={56}
                      height={56}
                      className="w-full h-full object-cover"
                      unoptimized
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-bold text-moshi-purple">
                      {name.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div></div>

                <div className="flex-1 min-w-0">
                  <div className="flex justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-sm font-extrabold text-gray-900">{name}</p>
                      {conv.otherUser.seller_status === "approved" && <SellerBadge size="sm" />}
                    </div>

                    {conv.unread > 0 && (
                      <span className="rounded-full moshi-gradient px-2 py-0.5 text-xs font-bold text-white">
                        {conv.unread}
                      </span>
                    )}
                  </div>

                  <p className={`truncate text-sm ${conv.unread > 0 ? "font-bold text-gray-800" : "text-gray-500"}`}>
                    {conv.lastMessage}
                  </p>

                  <p className="text-[10px] text-gray-400 mt-1">
                    {new Date(conv.updated_at).toLocaleDateString(
                      "fr-FR",
                      {
                        day: "2-digit",
                        month: "short",
                      }
                    )}
                  </p>
                </div>
              </Link>
            );
          })
        )}
      </section>
    </main>
  );
}
