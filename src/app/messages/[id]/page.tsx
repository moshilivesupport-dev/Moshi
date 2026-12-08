
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Send,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  Loader2,
  Mic,
  Square,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import SellerBadge from "@/components/ui/SellerBadge";

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  receiver_id: string;
  content: string | null;
  read: boolean;
  created_at: string;
  attachment_url?: string | null;
  message_type?: string | null;
  video_id?: string | null;
  videoPreview?: {
    id: string;
    caption: string | null;
    thumbnail_url: string | null;
    user_id: string;
    username: string | null;
  } | null;
  delivery?: "sending" | "sent" | "failed";
};

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  seller_status?: string | null;
};

type AccessState =
  | "checking"
  | "available"
  | "unavailable";

export default function ConversationPage() {
  const params = useParams();
  const router = useRouter();

  const conversationId = String(params.id);
  const supabase = useMemo(() => createClient(), []);

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number>(0);
  const recordingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [userId, setUserId] = useState("");
  const [otherUser, setOtherUser] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [content, setContent] = useState("");

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [accessState, setAccessState] =
    useState<AccessState>("checking");

  const loadMessages = useCallback(
    async (currentUserId: string) => {
      const { data, error: messageError } = await supabase
        .from("messages")
        .select(
          "id,conversation_id,sender_id,receiver_id,content,read,created_at,attachment_url,message_type,video_id"
        )
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(500);

      if (messageError) throw messageError;

      const loaded = (data ?? []) as Message[];
      const videoIds = [...new Set(loaded
        .filter(message => message.message_type === "video")
        .map(message => {
          if (message.video_id) return message.video_id;
          const match = message.attachment_url?.match(/\/(?:video|videos)\/([0-9a-f-]{36})(?:$|[/?#])/i);
          return match?.[1] || null;
        })
        .filter((id): id is string => !!id))];

      let enrichedMessages = loaded;
      if (videoIds.length > 0) {
        const { data: videoRows, error: videosError } = await supabase
          .from("videos")
          .select("id,caption,thumbnail_url,user_id")
          .in("id", videoIds);
        if (videosError) console.warn("Aperçu des vidéos partagées :", videosError);
        const videoList = videoRows || [];
        const authorIds = [...new Set(videoList.map(video => video.user_id).filter(Boolean))];
        const { data: authors } = authorIds.length
          ? await supabase.from("profiles").select("id,username").in("id", authorIds)
          : { data: [] };
        const authorMap = new Map((authors || []).map(author => [author.id, author.username]));
        const videoMap = new Map(videoList.map(video => [video.id, video]));
        enrichedMessages = loaded.map(message => {
          const match = message.video_id
            ? message.video_id
            : message.attachment_url?.match(/\/(?:video|videos)\/([0-9a-f-]{36})(?:$|[/?#])/i)?.[1];
          const video = match ? videoMap.get(match) : null;
          return {
            ...message,
            videoPreview: video ? {
              id: video.id,
              caption: video.caption,
              thumbnail_url: video.thumbnail_url,
              user_id: video.user_id,
              username: authorMap.get(video.user_id) || null,
            } : null,
          };
        });
      }

      setMessages(enrichedMessages);

      const unreadIds = loaded
        .filter(
          (message) =>
            message.receiver_id === currentUserId &&
            message.read !== true
        )
        .map((message) => message.id);

      if (unreadIds.length > 0) {
        const { data: updatedRows, error: updateError } = await supabase
          .from("messages")
          .update({ read: true })
          .in("id", unreadIds)
          .eq("receiver_id", currentUserId)
          .select("id");

        if (updateError) throw updateError;

        const updatedIds = new Set((updatedRows ?? []).map((row) => row.id));
        setMessages((current) =>
          current.map((message) =>
            updatedIds.has(message.id) ? { ...message, read: true } : message
          )
        );
      }
    },
    [conversationId, supabase]
  );

  const checkConversationAccess = useCallback(
    async (currentUserId: string) => {
      const { data: members, error: membershipError } =
        await supabase
          .from("conversation_members")
          .select("user_id")
          .eq("conversation_id", conversationId);

      if (membershipError) throw membershipError;

      const visibleMembers = members ?? [];

      const isMember = visibleMembers.some(
        (member) => member.user_id === currentUserId
      );

      const otherMember = visibleMembers.find(
        (member) => member.user_id !== currentUserId
      );

      if (!isMember || !otherMember) {
        setAccessState("unavailable");
        setOtherUser(null);
        setMessages([]);
        setContent("");
        return false;
      }

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select("id,username,full_name,avatar_url,seller_status")
          .eq("id", otherMember.user_id)
          .single();

      if (profileError) throw profileError;

      setOtherUser(profile as Profile);
      setAccessState("available");

      return true;
    },
    [conversationId, supabase]
  );

  const refreshConversation = useCallback(
    async (currentUserId: string) => {
      const canAccess = await checkConversationAccess(currentUserId);

      if (!canAccess) return;

      await loadMessages(currentUserId);
    },
    [checkConversationAccess, loadMessages]
  );

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function initialize() {
      setLoading(true);
      setError("");
      setAccessState("checking");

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

        setUserId(user.id);

        const canAccess = await checkConversationAccess(user.id);

        if (!active) return;

        if (!canAccess) {
          return;
        }

        await loadMessages(user.id);

        if (!active) return;

        channel = supabase
          .channel(`conversation-${conversationId}-${user.id}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "messages",
              filter: `conversation_id=eq.${conversationId}`,
            },
            () => {
              if (active) {
                void refreshConversation(user.id).catch((err) => {
                  console.error(
                    "Actualisation des messages :",
                    err
                  );
                });
              }
            }
          )
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR") {
              console.error(
                "Erreur de connexion Realtime à la conversation."
              );
            }
          });
      } catch (err) {
        console.error("Ouverture conversation :", err);

        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Impossible d'ouvrir cette conversation."
          );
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
  }, [
    conversationId,
    checkConversationAccess,
    loadMessages,
    refreshConversation,
    router,
    supabase,
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  async function handleRefresh() {
    if (!userId || refreshing || accessState !== "available") {
      return;
    }

    setRefreshing(true);
    setError("");

    try {
      await refreshConversation(userId);
    } catch (err) {
      console.error("Actualisation conversation :", err);
      setError("Impossible d'actualiser la conversation.");
    } finally {
      setRefreshing(false);
    }
  }

  async function sendMessage(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const text = content.trim();

    if (
      !text ||
      !userId ||
      !otherUser ||
      sending ||
      loading ||
      accessState !== "available"
    ) {
      return;
    }

    setSending(true);
    setError("");

    try {
      // Vérifie à nouveau l'accès juste avant l'envoi.
      const canAccess = await checkConversationAccess(userId);

      if (!canAccess) {
        setError(
          "Cette conversation n'est plus accessible. L'envoi est désactivé."
        );
        return;
      }

      const optimisticId = crypto.randomUUID();
      const optimisticMessage: Message = {
        id: optimisticId,
        conversation_id: conversationId,
        sender_id: userId,
        receiver_id: otherUser.id,
        content: text,
        read: false,
        created_at: new Date().toISOString(),
        delivery: "sending",
      };
      setMessages((current) => [...current, optimisticMessage]);
      setContent("");

      const { data: insertedMessage, error: insertError } = await supabase
        .from("messages")
        .insert({
          id: optimisticId,
          conversation_id: conversationId,
          sender_id: userId,
          receiver_id: otherUser.id,
          content: text,
          read: false,
        })
        .select("id,conversation_id,sender_id,receiver_id,content,read,created_at")
        .single();

      if (insertError || !insertedMessage) {
        setMessages((current) =>
          current.map((message) =>
            message.id === optimisticId
              ? { ...message, delivery: "failed" }
              : message
          )
        );
        setContent(text);
        if (
          insertError?.code === "42501" ||
          insertError?.code === "PGRST116"
        ) {
          setAccessState("unavailable");
          setOtherUser(null);
          setError(
            "Cette conversation n'est plus accessible. L'envoi a été refusé."
          );
          return;
        }
        throw insertError ?? new Error("Le message n'a pas été enregistré.");
      }

      setMessages((current) =>
        current.map((message) =>
          message.id === optimisticId
            ? { ...insertedMessage, delivery: "sent" }
            : message
        )
      );

      await loadMessages(userId);
      inputRef.current?.focus();
    } catch (err) {
      console.error("Envoi message :", err);

      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'envoyer le message."
      );
    } finally {
      setSending(false);
    }
  }

  async function startVoiceRecording() {
    if (!userId || !otherUser || accessState !== "available" || sending || uploadingVoice) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Les messages vocaux ne sont pas pris en charge par ce navigateur.");
      return;
    }
    try {
      setError("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      audioChunksRef.current = [];
      const preferred = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
      const mimeType = preferred.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordingStartedAtRef.current = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        setError("L'enregistrement vocal a été interrompu.");
        setRecordingVoice(false);
        stream.getTracks().forEach((track) => track.stop());
      };
      recorder.onstop = () => {
        if (recordingTimeoutRef.current) clearTimeout(recordingTimeoutRef.current);
        recordingTimeoutRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/mp4" });
        const durationMs = Math.max(500, Date.now() - recordingStartedAtRef.current);
        stream.getTracks().forEach((track) => track.stop());
        audioStreamRef.current = null;
        recorderRef.current = null;
        audioChunksRef.current = [];
        if (blob.size === 0) {
          setError("Aucun son n'a été enregistré.");
          return;
        }
        void (async () => {
          setUploadingVoice(true);
          setError("");
          try {
            const extension = blob.type.includes("webm") ? "webm" : blob.type.includes("ogg") ? "ogg" : blob.type.includes("mpeg") ? "mp3" : blob.type.includes("wav") ? "wav" : blob.type.includes("aac") ? "aac" : "m4a";
            const form = new FormData();
            form.append("file", new File([blob], `moshi-vocal.${extension}`, { type: blob.type || "audio/mp4" }));
            form.append("conversationId", conversationId);
            form.append("durationMs", String(durationMs));
            const response = await fetch("/api/messages/voice", { method: "POST", body: form });
            const result = await response.json().catch(() => null);
            if (!response.ok || !result?.message) throw new Error(result?.error || "Impossible d'envoyer le message vocal.");
            setMessages((current) => [...current, { ...result.message, delivery: "sent" }]);
            await loadMessages(userId);
          } catch (uploadError) {
            console.error("Envoi du vocal :", uploadError);
            setError(uploadError instanceof Error ? uploadError.message : "Impossible d'envoyer le message vocal.");
          } finally {
            setUploadingVoice(false);
          }
        })();
      };
      recorder.start(250);
      recordingTimeoutRef.current = setTimeout(() => stopVoiceRecording(), 180000);
      setRecordingVoice(true);
    } catch (recordError) {
      console.error("Accès au microphone :", recordError);
      setError(recordError instanceof Error && recordError.name === "NotAllowedError"
        ? "Autorise l'accès au microphone dans les réglages de ton navigateur."
        : "Impossible d'activer le microphone.");
      audioStreamRef.current?.getTracks().forEach((track) => track.stop());
      audioStreamRef.current = null;
    }
  }

  function stopVoiceRecording() {
    if (recordingTimeoutRef.current) clearTimeout(recordingTimeoutRef.current);
    recordingTimeoutRef.current = null;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      setRecordingVoice(false);
      recorder.stop();
    }
  }

  useEffect(() => () => {
    if (recordingTimeoutRef.current) clearTimeout(recordingTimeoutRef.current);
    recordingTimeoutRef.current = null;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.stop();
    }
    audioStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function retryFailedMessage(message: Message) {
    const text = (message.content ?? "").trim();
    if (!text || !userId || !otherUser || sending || accessState !== "available") return;

    setSending(true);
    setError("");
    setMessages((current) =>
      current.map((item) =>
        item.id === message.id ? { ...item, delivery: "sending" } : item
      )
    );

    try {
      const { data: existing, error: lookupError } = await supabase
        .from("messages")
        .select("id,conversation_id,sender_id,receiver_id,content,read,created_at")
        .eq("id", message.id)
        .maybeSingle();
      if (lookupError) throw lookupError;

      let saved = existing;
      if (!saved) {
        const { data, error: insertError } = await supabase
          .from("messages")
          .insert({
            id: message.id,
            conversation_id: conversationId,
            sender_id: userId,
            receiver_id: otherUser.id,
            content: text,
            read: false,
          })
          .select("id,conversation_id,sender_id,receiver_id,content,read,created_at")
          .single();
        if (insertError || !data) {
          throw insertError ?? new Error("Le message n'a pas été enregistré.");
        }
        saved = data;
      }

      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...saved, delivery: "sent" } : item
        )
      );
      await loadMessages(userId);
    } catch (err) {
      console.error("Nouvelle tentative d'envoi impossible :", err);
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, delivery: "failed" } : item
        )
      );
      setError("Impossible d'envoyer le message. Vérifie ta connexion et réessaie.");
    } finally {
      setSending(false);
    }
  }

  const displayName =
    otherUser?.full_name ||
    otherUser?.username ||
    "Conversation";

  function formatTime(date: string) {
    return new Date(date).toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <main className="flex min-h-[100dvh] flex-col bg-moshi-bg pb-[env(safe-area-inset-bottom)]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-gray-100 bg-white/95 px-4 py-3 pt-[max(env(safe-area-inset-top),12px)] shadow-sm backdrop-blur-xl">
        <Link
          href="/messages"
          aria-label="Retour aux messages"
          className="shrink-0"
        >
          <ArrowLeft className="w-6 h-6" />
        </Link>

        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-100 to-blue-100 font-bold text-moshi-purple ring-2 ring-purple-100">
          {displayName.charAt(0).toUpperCase()}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="font-bold truncate">{displayName}</h1>
            {otherUser?.seller_status === "approved" && <SellerBadge size="sm" />}
          </div>

          <p className="text-xs text-gray-500 truncate">
            {accessState === "unavailable"
              ? "Conversation inaccessible"
              : otherUser?.username
                ? `@${otherUser.username}`
                : "Messagerie Moshi"}
          </p>
        </div>

        {accessState === "available" && (
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            aria-label="Actualiser les messages"
            className="p-2 text-gray-500 disabled:opacity-50"
          >
            {refreshing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <RefreshCw className="w-5 h-5" />
            )}
          </button>
        )}
      </header>

      {loading ? (
        <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-4">
          <div className="h-16 w-3/4 animate-pulse self-start rounded-2xl bg-white" />
          <div className="h-14 w-2/3 animate-pulse self-end rounded-2xl bg-purple-100" />
          <div className="h-20 w-4/5 animate-pulse self-start rounded-2xl bg-white" />
          <div className="h-14 w-1/2 animate-pulse self-end rounded-2xl bg-purple-100" />
        </section>
      ) : accessState === "unavailable" ? (
        <section className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm w-full bg-white rounded-3xl p-7 text-center shadow-sm">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-50 flex items-center justify-center">
              <ShieldAlert className="w-8 h-8 text-red-500" />
            </div>

            <h2 className="text-lg font-bold text-gray-900 mb-2">
              Conversation inaccessible
            </h2>

            <p className="text-sm leading-6 text-gray-500">
              Cette conversation n'est plus accessible. Elle a
              peut-être été rendue indisponible à la suite d'un
              blocage entre les participants, ou ton accès a été
              retiré.
            </p>

            <Link
              href="/messages"
              className="inline-flex items-center justify-center mt-6 w-full rounded-full bg-moshi-purple text-white font-semibold py-3"
            >
              Retour à la messagerie
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 pb-8">
            {error && (
              <p className="p-3 rounded-xl bg-red-50 text-red-600 text-sm">
                {error}
              </p>
            )}

            {messages.length === 0 ? (
              <div className="text-center py-20 text-gray-400">
                <MessageCircle className="w-12 h-12 mx-auto mb-3" />

                <p className="text-sm">
                  Commencez la conversation !
                </p>
              </div>
            ) : (
              messages.map((message) => {
                const mine = message.sender_id === userId;

                return (
                  <div
                    key={message.id}
                    className={`flex ${
                      mine ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 shadow-sm ${
                        mine
                          ? "moshi-gradient text-white rounded-br-sm"
                          : "border border-gray-100 bg-white text-moshi-text rounded-bl-sm"
                      }`}
                    >
                      {message.message_type === "audio" && message.attachment_url && (
                        <div className="mb-1 min-w-0">
                          <audio
                            controls
                            preload="none"
                            src={`/api/messages/voice?messageId=${encodeURIComponent(message.id)}`}
                            className="h-10 w-[min(260px,65vw)] max-w-full"
                            aria-label="Écouter le message vocal"
                          />
                        </div>
                      )}
                      {message.message_type === "video" && message.videoPreview ? (
                        <Link
                          href={`/videos/${message.videoPreview.id}?source=message&conversationId=${encodeURIComponent(conversationId)}`}
                          aria-label={`Lire la vidéo de @${message.videoPreview.username || "créateur Moshi"}`}
                          className="mb-2 flex w-[min(270px,68vw)] items-stretch overflow-hidden rounded-xl border border-white/15 bg-black/15 text-left transition active:scale-[0.99]"
                        >
                          <div className="relative h-[104px] w-[78px] shrink-0 overflow-hidden bg-black/25">
                            {message.videoPreview.thumbnail_url ? (
                              <img
                                src={message.videoPreview.thumbnail_url.startsWith(`thumbnails/${message.videoPreview.user_id}/`)
                                  ? `/api/videos/${encodeURIComponent(message.videoPreview.id)}?thumbnail=1`
                                  : message.videoPreview.thumbnail_url}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                                onError={(event) => { event.currentTarget.style.display = "none"; }}
                              />
                            ) : null}
                            <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow-md">▶</span>
                          </div>
                          <div className="flex min-w-0 flex-1 flex-col justify-center p-2.5">
                            <p className="truncate text-[11px] font-bold opacity-75">
                              @{message.videoPreview.username || "créateur Moshi"}
                            </p>
                            <p className="mt-1 line-clamp-3 break-words text-xs leading-snug">
                              {message.videoPreview.caption || "Vidéo partagée sur Moshi"}
                            </p>
                            <p className="mt-2 text-[10px] font-extrabold">Regarder la vidéo ↗</p>
                          </div>
                        </Link>
                      ) : message.message_type === "video" ? (
                        <div role="status" className="mb-2 flex w-[min(270px,68vw)] items-center gap-3 rounded-xl border border-white/15 bg-black/10 p-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/15 text-lg">▶</span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold">Vidéo indisponible</span>
                            <span className="mt-0.5 block text-[11px] leading-snug opacity-75">Cette vidéo a été supprimée ou son accès est restreint.</span>
                          </span>
                        </div>
                      ) : null}
                      {message.content && message.message_type !== "audio" && message.content !== "Je te partage cette vidéo Moshi" && (
                        <p className="text-sm whitespace-pre-wrap break-words">
                          {message.content}
                        </p>
                      )}
                      {message.message_type === "video" && !message.videoPreview && (
                        <p className="text-sm">Je te partage cette vidéo Moshi</p>
                      )}

                      <div
                        className={`text-[10px] mt-1 text-right ${
                          mine ? "text-white/70" : "text-gray-400"
                        }`}
                      >
                        {formatTime(message.created_at)}
                        {mine && (
                          message.delivery === "sending"
                            ? " · Envoi…"
                            : message.delivery === "failed"
                              ? " · Échec"
                              : message.read
                                ? " · Lu"
                                : " · Envoyé"
                        )}
                      </div>
                      {mine && message.delivery === "failed" && (
                        <button
                          type="button"
                          onClick={() => void retryFailedMessage(message)}
                          className="mt-1 text-[10px] font-bold text-red-500 underline"
                        >
                          Réessayer l’envoi
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            <div ref={bottomRef} />
          </section>

          <form
            onSubmit={sendMessage}
            className="sticky bottom-[calc(88px+env(safe-area-inset-bottom))] flex items-center gap-2 border-t border-gray-100 bg-white/95 p-3 pb-3 backdrop-blur-xl"
          >
            <button
              type="button"
              onClick={() => recordingVoice ? stopVoiceRecording() : void startVoiceRecording()}
              disabled={loading || sending || uploadingVoice || !otherUser || accessState !== "available"}
              aria-label={recordingVoice ? "Arrêter l'enregistrement vocal" : uploadingVoice ? "Envoi du vocal" : "Enregistrer un message vocal"}
              title={recordingVoice ? "Terminer le vocal" : "Message vocal"}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${recordingVoice ? "border-red-300 bg-red-50 text-red-600 animate-pulse" : "border-gray-200 bg-white text-gray-600"} disabled:opacity-40`}
            >
              {recordingVoice ? <Square className="h-4 w-4 fill-current" /> : uploadingVoice ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
            </button>
            <input
              ref={inputRef}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={recordingVoice ? "Enregistrement vocal… touche le carré pour terminer" : "Écrire un message..."}
              maxLength={5000}
              disabled={
                loading ||
                sending ||
                recordingVoice ||
                uploadingVoice ||
                !userId ||
                !otherUser ||
                accessState !== "available"
              }
              className="min-w-0 flex-1 rounded-full border border-gray-100 bg-gray-50 px-4 py-3 text-sm outline-none focus:border-purple-200 focus:bg-white"
            />

            <button
              type="submit"
              disabled={
                !content.trim() ||
                sending ||
                recordingVoice ||
                uploadingVoice ||
                loading ||
                !otherUser ||
                accessState !== "available"
              }
              aria-label="Envoyer"
              className="moshi-gradient flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </form>
        </>
      )}
    </main>
  );
}
