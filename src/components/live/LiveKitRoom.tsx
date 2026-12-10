"use client";

import { useEffect, useRef, useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useTracks,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import type { TrackReference } from "@livekit/components-react";
import { ConnectionState, RoomEvent, Track, VideoPresets, VideoQuality as LiveKitVideoQuality } from "livekit-client";
import type { LocalVideoTrack, TrackProcessor } from "livekit-client";
import { useMoshiSettings } from "@/components/providers/MoshiSettingsProvider";
import { createClient } from "@/lib/supabase/client";
import {
  Loader2,
  VideoOff,
  MicOff,
  CameraOff,
  UserRound,
  Crown,
  ShieldCheck,
} from "lucide-react";

/**
 * Applique un filtre CSS (couleur + lissage « beauté ») à la caméra publiée, pour que les spectateurs le voient.
 * Fonctionne là où canvas 2D supporte `ctx.filter` (Chrome, Android, Firefox, Safari récent) ;
 * ailleurs la vidéo passe sans filtre.
 */
class MoshiFilterProcessor {
  name = "moshi-filter";
  processedTrack?: MediaStreamTrack;
  filter = "none";
  private video: HTMLVideoElement | null = null;
  private timer: number | null = null;

  async init(opts: { track: MediaStreamTrack }) {
    await this.start(opts.track);
  }

  async restart(opts: { track: MediaStreamTrack }) {
    this.stop();
    await this.start(opts.track);
  }

  async destroy() {
    this.stop();
  }

  private async start(track: MediaStreamTrack) {
    const trackSettings = track.getSettings();
    const width = trackSettings.width || 1280;
    const height = trackSettings.height || 720;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream([track]);
    await video.play().catch(() => undefined);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    this.video = video;
    this.processedTrack = canvas.captureStream(30).getVideoTracks()[0];
    this.timer = window.setInterval(() => {
      if (!ctx || video.readyState < 2) return;
      ctx.filter = this.filter;
      ctx.drawImage(video, 0, 0, width, height);
    }, 33);
  }

  private stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.processedTrack?.stop();
    this.processedTrack = undefined;
    if (this.video) this.video.srcObject = null;
    this.video = null;
  }
}

export type LiveMediaControls = {
  microphoneEnabled: boolean;
  cameraEnabled: boolean;
  toggleMicrophone: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  flipCamera: () => Promise<void>;
};

type Props = {
  roomName: string;
  participantName: string;
  isHost: boolean;
  onControlsReady?: (controls: LiveMediaControls | null) => void;
  onViewerCountChange?: (count: number) => void;
  /** Filtre CSS appliqué à la caméra publiée (ex. « sepia(0.3) »). */
  videoFilter?: string;
};

type TokenResponse = {
  token: string;
  roomName: string;
  isHost: boolean;
  isModerator: boolean;
  isGuest: boolean;
  canPublish: boolean;
  livekitUrl: string;
  hostId: string;
  moderatorIds: string[];
  error?: string;
};

type MatchLayout = {
  active: boolean;
  opponentId: string | null;
  status: string | null;
  teamAScore: number;
  teamBScore: number;
};

export default function LiveKitRoomComponent({
  roomName,
  participantName,
  onControlsReady,
  onViewerCountChange,
  videoFilter,
}: Props) {
  const [tokenData, setTokenData] = useState<TokenResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [matchLayout, setMatchLayout] = useState<MatchLayout>({
    active: false,
    opponentId: null,
    status: null,
    teamAScore: 0,
    teamBScore: 0,
  });

  const liveId = roomName.replace(/^live-/, "");

  // Le statut du match vient de la ligne "lives" existante.
  // L'identité LiveKit est l'ID Supabase : opponent_id correspond donc
  // directement à l'identité du deuxième diffuseur.
  useEffect(() => {
    if (!liveId) return;

    const supabase = createClient();
    let cancelled = false;
    let resultTimer: ReturnType<typeof setTimeout> | undefined;

    const applyMatch = (row: any) => {
      if (cancelled || !row) return;
      if (resultTimer) clearTimeout(resultTimer);
      const isBattleVisible = (row.match_status === "active" || row.match_status === "finished") && !!row.opponent_id;
      setMatchLayout({
        active: isBattleVisible,
        opponentId: isBattleVisible && typeof row.opponent_id === "string" ? row.opponent_id : null,
        status: row.match_status || null,
        teamAScore: Number(row.team_a_score || 0),
        teamBScore: Number(row.team_b_score || 0),
      });
      if (row.match_status === "finished" && isBattleVisible) {
        resultTimer = setTimeout(() => {
          if (!cancelled) setMatchLayout((current) => ({ ...current, active: false }));
        }, 8000);
      }
    };

    const loadMatch = async () => {
      const { data, error: queryError } = await supabase
        .from("lives")
        .select("match_status, opponent_id, team_a_score, team_b_score")
        .eq("id", liveId)
        .maybeSingle();

      if (queryError) {
        console.error("État du Match Live :", queryError);
        return;
      }
      applyMatch(data);
    };

    void loadMatch();

    const channel = supabase
      .channel(`live-match-layout-${liveId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lives",
          filter: `id=eq.${liveId}`,
        },
        (payload) => applyMatch(payload.new)
      )
      .subscribe();

    return () => {
      cancelled = true;
      if (resultTimer) clearTimeout(resultTimer);
      void supabase.removeChannel(channel);
    };
  }, [liveId]);

  useEffect(() => {
    const handleTokenRefresh = (event: Event) => {
      const customEvent = event as CustomEvent<{ liveId?: string }>;
      if (customEvent.detail?.liveId !== liveId) return;
      setRefreshVersion((version) => version + 1);
    };

    window.addEventListener("moshi-livekit-refresh", handleTokenRefresh);
    return () => {
      window.removeEventListener("moshi-livekit-refresh", handleTokenRefresh);
    };
  }, [liveId]);

  useEffect(() => {
    const controller = new AbortController();

    async function getToken() {
      try {
        setLoading(true);
        setError("");
        setTokenData(null);
        onControlsReady?.(null);

        const params = new URLSearchParams({
          room: roomName,
          name: participantName,
        });

        const response = await fetch(
          `/api/livekit/token?${params.toString()}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = (await response.json()) as TokenResponse;

        if (!response.ok) {
          throw new Error(data.error || "Impossible de rejoindre le live.");
        }

        if (
          !data.token ||
          !data.livekitUrl ||
          !data.hostId ||
          !Array.isArray(data.moderatorIds)
        ) {
          throw new Error("Réponse LiveKit incomplète.");
        }

        if (!controller.signal.aborted) setTokenData(data);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Une erreur est survenue.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void getToken();
    return () => controller.abort();
  }, [roomName, participantName, onControlsReady, refreshVersion]);

  useEffect(() => {
    return () => {
      onControlsReady?.(null);
      onViewerCountChange?.(0);
    };
  }, [onControlsReady, onViewerCountChange]);

  if (loading) {
    return (
      <div className="pointer-events-none absolute left-0 right-0 top-[max(env(safe-area-inset-top),16px)] z-10 flex justify-center px-4 text-white">
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3 py-2 text-[11px] text-white/85 shadow-lg backdrop-blur-md">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Connexion vidéo…</span>
        </div>
      </div>
    );
  }

  if (error || !tokenData) {
    return (
      <div className="pointer-events-none absolute inset-0 z-[1] flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-black to-zinc-950 px-6 text-center text-white">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.06]">
          <VideoOff className="h-7 w-7 text-white/55" />
        </div>
        <p className="mt-4 text-sm font-semibold text-white/85">Flux vidéo momentanément indisponible</p>
        <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-white/50">
          {error || "Impossible de rejoindre ce live pour le moment."}
        </p>
        <button
          type="button"
          onClick={() => setRefreshVersion((version) => version + 1)}
          className="pointer-events-auto mt-4 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-[11px] font-semibold text-white"
        >
          Réessayer
        </button>
      </div>
    );
  }

  return (
    <LiveKitRoom
      key={`${tokenData.roomName}-${tokenData.token}`}
      serverUrl={tokenData.livekitUrl}
      token={tokenData.token}
      connect
      video={tokenData.canPublish}
      audio={tokenData.canPublish}
      options={{ adaptiveStream: true, dynacast: true }}
      className="absolute inset-0 h-full w-full bg-black"
    >
      {tokenData.isHost && (
        <LiveRecordingController liveId={liveId} isHost={tokenData.isHost} />
      )}
      <RoomAudioRenderer />
      <LiveVideoLayout
        hostId={tokenData.hostId}
        moderatorIds={tokenData.moderatorIds}
        canPublish={tokenData.canPublish}
        matchLayout={matchLayout}
        onControlsReady={onControlsReady}
        onViewerCountChange={onViewerCountChange}
        videoFilter={videoFilter}
      />
    </LiveKitRoom>
  );
}


function LiveRecordingController({ liveId, isHost }: { liveId: string; isHost: boolean }) {
  const room = useRoomContext();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!isHost || !liveId) return;

    const startRecording = async () => {
      if (startedRef.current) return;
      startedRef.current = true;
      try {
        const response = await fetch("/api/live/recording", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start", liveId }),
        });
        const result = await response.json().catch(() => null) as {
          recording?: boolean;
          reason?: string;
          message?: string;
          error?: string;
        } | null;
        if (!response.ok) {
          startedRef.current = false;
          console.warn("Enregistrement LIVE R2 non démarré :", result?.error || response.status);
          return;
        }
        if (!result?.recording && result?.reason === "r2_s3_credentials_missing") {
          console.info("Enregistrement LIVE désactivé : identifiants S3 R2 à configurer.");
        }
      } catch (error) {
        startedRef.current = false;
        console.warn("Impossible de démarrer l'enregistrement LIVE :", error);
      }
    };

    if (room.state === ConnectionState.Connected) void startRecording();
    room.on(RoomEvent.Connected, startRecording);
    return () => {
      room.off(RoomEvent.Connected, startRecording);
    };
  }, [room, isHost, liveId]);

  return null;
}

function AvatarPlaceholder({
  name,
  large = false,
}: {
  name: string;
  large?: boolean;
}) {
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-zinc-800 via-zinc-950 to-black text-white">
      <div
        className={`flex items-center justify-center rounded-full border border-white/15 bg-white/10 font-bold ${
          large ? "h-20 w-20 text-3xl sm:h-24 sm:w-24 sm:text-4xl" : "h-10 w-10 text-lg"
        }`}
      >
        {initial}
      </div>
      {large && <p className="mt-3 text-xs text-white/70">Caméra désactivée</p>}
    </div>
  );
}

function RoleLabel({ role }: { role: "host" | "moderator" }) {
  if (role === "host") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-yellow-400/30 bg-yellow-400/10 px-1.5 py-0.5 text-[9px] font-extrabold text-yellow-200">
        <Crown size={10} />
        HÔTE
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-violet-200">
      <ShieldCheck size={10} />
      MODÉRATEUR
    </span>
  );
}

function LiveVideoLayout({
  hostId,
  moderatorIds,
  canPublish,
  matchLayout,
  onControlsReady,
  onViewerCountChange,
  videoFilter,
}: {
  hostId: string;
  moderatorIds: string[];
  canPublish: boolean;
  matchLayout: MatchLayout;
  onControlsReady?: (controls: LiveMediaControls | null) => void;
  onViewerCountChange?: (count: number) => void;
  videoFilter?: string;
}) {
  const { localParticipant } = useLocalParticipant();
  const room = useRoomContext();
  const participants = useParticipants();
  const { settings } = useMoshiSettings();
  const [isWifiNetwork, setIsWifiNetwork] = useState(false);
  const [isWeakConnection, setIsWeakConnection] = useState(false);
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: EventTarget & { type?: string; effectiveType?: string; downlink?: number } }).connection;
    const updateNetwork = () => {
      setIsWifiNetwork(connection?.type === "wifi");
      setIsWeakConnection(!!connection && (
        connection.effectiveType === "slow-2g" ||
        connection.effectiveType === "2g" ||
        (typeof connection.downlink === "number" && connection.downlink < 1.5)
      ));
    };
    updateNetwork();
    connection?.addEventListener("change", updateNetwork);
    return () => connection?.removeEventListener("change", updateNetwork);
  }, []);
  const cameraTracks = useTracks(
    [{ source: Track.Source.Camera, withPlaceholder: false }],
    { onlySubscribed: false }
  );

  const visibleTracks = cameraTracks.filter(
    (track): track is TrackReference => track.publication !== undefined
  );

  useEffect(() => {
    const networkQuality = isWifiNetwork ? settings.wifiQuality : settings.mobileQuality;
    const selected = settings.dataSaver
      ? "low"
      : settings.playbackQuality !== "auto"
        ? settings.playbackQuality
        : networkQuality;
    const quality = selected === "low"
      ? LiveKitVideoQuality.LOW
      : selected === "medium"
        ? LiveKitVideoQuality.MEDIUM
        : selected === "high"
          ? LiveKitVideoQuality.HIGH
          : null;
    if (!quality) return;
    visibleTracks.forEach((track) => {
      const publication = track.publication as typeof track.publication & { setVideoQuality?: (value: LiveKitVideoQuality) => void };
      publication?.setVideoQuality?.(quality);
    });
  }, [visibleTracks, isWifiNetwork, settings.dataSaver, settings.playbackQuality, settings.mobileQuality, settings.wifiQuality]);

  const findCameraTrack = (identity: string) =>
    visibleTracks.find((track) => track.participant.identity === identity);

  const hostParticipant = participants.find(
    (participant) => participant.identity === hostId
  );

  // Force l'abonnement au flux caméra de l'hôte côté spectateur.
  // LiveKit peut connaître la publication distante sans encore avoir
  // souscrit au média ; VideoTrack ne peut alors rien afficher.
  useEffect(() => {
    const remoteHost = room.remoteParticipants.get(hostId);
    const hostCameraPublication = remoteHost?.getTrackPublication(Track.Source.Camera);
    if (hostCameraPublication && !hostCameraPublication.isSubscribed) {
      void hostCameraPublication.setSubscribed(true);
    }
  }, [room, participants, hostId]);
  const opponentParticipant = matchLayout.opponentId
    ? participants.find(
        (participant) => participant.identity === matchLayout.opponentId
      )
    : undefined;
  const [opponentSeen, setOpponentSeen] = useState(false);

  useEffect(() => {
    if (opponentParticipant) setOpponentSeen(true);
  }, [opponentParticipant]);

  // Seuls les diffuseurs invités/co-animateurs occupent une vignette.
  // Les spectateurs distants et le participant local ne sont jamais une scène.
  const guestParticipants = participants
    .filter(
      (participant) =>
        participant.identity !== hostId &&
        participant.identity !== localParticipant.identity &&
        participant.permissions?.canPublish === true &&
        (!matchLayout.active ||
          participant.identity !== matchLayout.opponentId)
    )
    .sort((a, b) => a.identity.localeCompare(b.identity));

  // En match, seules les personnes autorisées à publier une vidéo
  // peuvent occuper l'une des quatre grandes cases. Les spectateurs
  // restent dans la liste miniature et ne prennent pas une case.
  const matchGuestPublishers = guestParticipants.filter(
    (participant) => participant.permissions?.canPublish === true
  );
  const fourWayMatch =
    matchLayout.active &&
    !!hostParticipant &&
    !!opponentParticipant &&
    matchGuestPublishers.length >= 2;
  const fourWayGuests = fourWayMatch
    ? matchGuestPublishers.slice(0, 2)
    : [];
  const extraMatchParticipants = fourWayMatch
    ? guestParticipants.filter(
        (participant) =>
          !fourWayGuests.some(
            (guest) => guest.identity === participant.identity
          )
      )
    : guestParticipants;

  const [cameraEnabled, setCameraEnabled] = useState(localParticipant.isCameraEnabled);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(
    localParticipant.isMicrophoneEnabled
  );

  useEffect(() => {
    // remoteParticipants ne contient jamais le participant local.
    // On compte donc les spectateurs distants, puis on ajoute le participant
    // local uniquement s'il n'est pas l'hôte. Cela évite le zéro permanent
    // côté spectateur lorsque useParticipants ne renvoie que les participants distants.
    const remoteAudience = Array.from(room.remoteParticipants.values()).filter(
      (participant) => participant.identity !== hostId
    ).length;
    const localAudience = localParticipant.identity !== hostId ? 1 : 0;
    onViewerCountChange?.(remoteAudience + localAudience);
  }, [participants, room, localParticipant, hostId, onViewerCountChange]);

  async function toggleCamera() {
    if (!canPublish) return;
    try {
      const next = !localParticipant.isCameraEnabled;
      const capture = settings.sellerUploadQuality === "1080p"
        ? { resolution: VideoPresets.h1080.resolution }
        : settings.sellerUploadQuality === "720p"
          ? { resolution: VideoPresets.h720.resolution }
          : settings.sellerUploadQuality === "480p"
            ? { resolution: VideoPresets.h360.resolution }
            : undefined;
      await localParticipant.setCameraEnabled(next, capture);
      setCameraEnabled(next);
    } catch (error) {
      console.error("Erreur caméra :", error);
    }
  }

  useEffect(() => {
    if (!canPublish || !localParticipant.isCameraEnabled || settings.sellerUploadQuality === "auto") return;
    const capture = settings.sellerUploadQuality === "1080p"
      ? { resolution: VideoPresets.h1080.resolution }
      : settings.sellerUploadQuality === "720p"
        ? { resolution: VideoPresets.h720.resolution }
        : { resolution: VideoPresets.h360.resolution };
    let cancelled = false;
    void (async () => {
      try {
        await localParticipant.setCameraEnabled(false);
        if (!cancelled) await localParticipant.setCameraEnabled(true, capture);
      } catch (error) {
        console.error("Application de la qualité caméra vendeur :", error);
      }
    })();
    return () => { cancelled = true; };
  }, [canPublish, localParticipant, settings.sellerUploadQuality]);

  const facingRef = useRef<"user" | "environment">("user");
  const processorRef = useRef<{ processor: MoshiFilterProcessor; track: LocalVideoTrack } | null>(null);

  async function flipCamera() {
    if (!canPublish) return;
    try {
      const track = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
      if (!track) return;
      // Lire la caméra réellement active évite de désynchroniser le bouton
      // si le navigateur a choisi une caméra différente de celle attendue.
      const activeFacing = track.mediaStreamTrack.getSettings().facingMode;
      const currentFacing = activeFacing === "user" || activeFacing === "environment"
        ? activeFacing
        : facingRef.current;
      const next = currentFacing === "user" ? "environment" : "user";
      await track.restartTrack({ facingMode: next });
      facingRef.current = next;
    } catch (error) {
      console.error("Retourner la caméra :", error);
    }
  }

  useEffect(() => {
    if (!canPublish) return;
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
    if (!track) return;
    const wanted = videoFilter && videoFilter !== "none" ? videoFilter : null;
    void (async () => {
      try {
        const current = processorRef.current;
        if (current && current.track !== track) processorRef.current = null;
        if (wanted) {
          if (processorRef.current) {
            processorRef.current.processor.filter = wanted;
          } else {
            const processor = new MoshiFilterProcessor();
            processor.filter = wanted;
            processorRef.current = { processor, track };
            await track.setProcessor(processor as unknown as TrackProcessor<Track.Kind.Video>);
          }
        } else if (processorRef.current) {
          processorRef.current = null;
          await track.stopProcessor();
        }
      } catch (error) {
        console.error("Filtre caméra :", error);
        processorRef.current = null;
      }
    })();
  }, [canPublish, localParticipant, videoFilter, cameraEnabled]);

  async function toggleMicrophone() {
    if (!canPublish) return;
    try {
      const next = !localParticipant.isMicrophoneEnabled;
      await localParticipant.setMicrophoneEnabled(next);
      setMicrophoneEnabled(next);
    } catch (error) {
      console.error("Erreur microphone :", error);
    }
  }

  useEffect(() => {
    if (!canPublish) {
      onControlsReady?.(null);
      return;
    }
    setCameraEnabled(localParticipant.isCameraEnabled);
    setMicrophoneEnabled(localParticipant.isMicrophoneEnabled);
    onControlsReady?.({
      microphoneEnabled: localParticipant.isMicrophoneEnabled,
      cameraEnabled: localParticipant.isCameraEnabled,
      toggleMicrophone,
      toggleCamera,
      flipCamera,
    });
  }, [
    canPublish,
    localParticipant,
    microphoneEnabled,
    cameraEnabled,
    onControlsReady,
  ]);

  const hostTrack = findCameraTrack(hostId);
  const opponentTrack = matchLayout.opponentId
    ? findCameraTrack(matchLayout.opponentId)
    : undefined;
  const hostCameraActive = !!hostParticipant?.isCameraEnabled && !!hostTrack;
  const opponentCameraActive =
    !!opponentParticipant?.isCameraEnabled && !!opponentTrack;

  const renderVideo = (
    participant: typeof hostParticipant,
    track: TrackReference | undefined,
    cameraActive: boolean,
    fallbackName: string,
    role: "host" | "moderator" | "participant"
  ) => (
    <div className="relative min-h-0 min-w-0 overflow-hidden bg-zinc-950">
      {cameraActive && track ? (
        <VideoTrack trackRef={track} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0">
          <AvatarPlaceholder name={participant?.name || fallbackName} large />
        </div>
      )}
      <div className="absolute bottom-3 left-3 z-10 flex max-w-[94%] items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-xs text-white backdrop-blur">
        <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
        <span className="max-w-[130px] truncate">
          {participant?.name || fallbackName}
        </span>
        {role !== "participant" && <RoleLabel role={role} />}
        {!cameraActive && <CameraOff size={12} className="text-white/80" />}
        {participant && !participant.isMicrophoneEnabled && (
          <MicOff size={12} className="text-red-300" />
        )}
      </div>
    </div>
  );

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      {canPublish && isWeakConnection && (
        <div className="absolute left-3 right-3 top-3 z-[80] rounded-xl border border-amber-200/30 bg-amber-500/90 px-3 py-2 text-center text-[11px] font-semibold text-white shadow-lg">
          Connexion faible : Moshi peut réduire la qualité pour éviter les coupures.
        </div>
      )}
      <style jsx global>{`
        @keyframes battleVs {
          0% { transform: translate(-50%, -50%) scale(2.2) rotate(-18deg); opacity: 0; }
          65% { transform: translate(-50%, -50%) scale(0.92) rotate(4deg); opacity: 1; }
          100% { transform: translate(-50%, -50%) scale(1) rotate(0); opacity: 1; }
        }
        @keyframes battleConfetti {
          0% { transform: translateY(12px) rotate(0) scale(.5); opacity: 0; }
          25% { opacity: 1; }
          100% { transform: translateY(-34px) rotate(160deg) scale(1.2); opacity: 0; }
        }
      `}</style>
      {matchLayout.active ? (
        <>
          {fourWayMatch ? (
            <>
              {/* Match à quatre : quatre cases strictement égales en 2 × 2. */}
              <div className="absolute inset-0 grid grid-cols-2 grid-rows-2 gap-[2px] bg-white/20">
                {renderVideo(hostParticipant, hostTrack, hostCameraActive, "Hôte du live", "host")}
                {renderVideo(
                  opponentParticipant,
                  opponentTrack,
                  opponentCameraActive,
                  "Adversaire",
                  matchLayout.opponentId && moderatorIds.includes(matchLayout.opponentId)
                    ? "moderator"
                    : "participant"
                )}
                {fourWayGuests.map((participant) => {
                  const track = findCameraTrack(participant.identity);
                  const cameraActive = participant.isCameraEnabled && !!track;
                  return (
                    <div key={participant.identity} className="relative min-h-0 min-w-0">
                      {renderVideo(
                        participant,
                        track,
                        cameraActive,
                        participant.name || "Invité",
                        moderatorIds.includes(participant.identity)
                          ? "moderator"
                          : "participant"
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30 bg-black/85 px-2.5 py-1 text-[10px] font-black text-white shadow-xl">
                VS
              </div>
            </>
          ) : (
            <>
              {/* Battle à deux : deux flux côte à côte, au-dessus de la zone de chat. */}
              <div className="absolute left-0 right-0 top-[226px] z-[8] h-[min(24dvh,260px)] min-h-[150px] overflow-hidden border-y border-white/10 bg-black">
                <div className="absolute inset-0 grid grid-cols-2 grid-rows-1">
                  {renderVideo(hostParticipant, hostTrack, hostCameraActive, "Hôte du live", "host")}
                  {renderVideo(
                    opponentParticipant,
                    opponentTrack,
                    opponentCameraActive,
                    "Adversaire",
                    matchLayout.opponentId && moderatorIds.includes(matchLayout.opponentId)
                      ? "moderator"
                      : "participant"
                  )}
                </div>
                <div className="pointer-events-none absolute bottom-0 left-1/2 top-0 z-20 w-px -translate-x-1/2 bg-white/35 shadow-[0_0_12px_rgba(255,255,255,0.45)]" />
                <div className="pointer-events-none absolute left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/35 bg-gradient-to-br from-violet-600 to-pink-500 px-3 py-1.5 text-xs font-black text-white shadow-[0_0_24px_rgba(217,70,239,0.45)] animate-[battleVs_650ms_ease-out]">
                  VS
                </div>
                {matchLayout.status === "finished" && (
                  <>
                    <div className={`pointer-events-none absolute bottom-14 left-2 z-30 rounded-full px-2.5 py-1 text-[10px] font-black ${matchLayout.teamAScore === matchLayout.teamBScore ? "bg-zinc-700/90 text-white" : matchLayout.teamAScore > matchLayout.teamBScore ? "bg-amber-300 text-zinc-950" : "bg-zinc-700/90 text-white"}`}>
                      {matchLayout.teamAScore === matchLayout.teamBScore ? "ÉGALITÉ" : matchLayout.teamAScore > matchLayout.teamBScore ? "👑 GAGNÉ" : "PERDU"}
                    </div>
                    <div className={`pointer-events-none absolute bottom-14 right-2 z-30 rounded-full px-2.5 py-1 text-[10px] font-black ${matchLayout.teamAScore === matchLayout.teamBScore ? "bg-zinc-700/90 text-white" : matchLayout.teamBScore > matchLayout.teamAScore ? "bg-amber-300 text-zinc-950" : "bg-zinc-700/90 text-white"}`}>
                      {matchLayout.teamAScore === matchLayout.teamBScore ? "ÉGALITÉ" : matchLayout.teamBScore > matchLayout.teamAScore ? "👑 GAGNÉ" : "PERDU"}
                    </div>
                    {matchLayout.teamAScore !== matchLayout.teamBScore && Array.from({length:10}).map((_,index)=><span key={index} className="pointer-events-none absolute z-30 animate-[battleConfetti_2s_ease-out_infinite] text-sm" style={{left:matchLayout.teamAScore>matchLayout.teamBScore?`${8+(index*7)%34}%`:`${58+(index*7)%34}%`,top:`${8+(index*11)%55}%`,animationDelay:`${index*90}ms`}}>✦</span>)}
                  </>
                )}
                {!opponentParticipant && (
                  <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex w-1/2 items-center justify-center bg-zinc-900/70">
                    <div className="flex flex-col items-center gap-2 text-white/75">
                      <Loader2 size={22} className="animate-spin" />
                      <span className="text-[10px] font-semibold">{opponentSeen ? "Connexion perdue…" : "En attente…"}</span>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
          {fourWayMatch && !opponentParticipant && (
            <div className="absolute left-1/2 top-[72%] z-20 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[10px] text-white/80 md:left-[75%] md:top-1/2">
              Connexion de l’adversaire…
            </div>
          )}
          {extraMatchParticipants.length > 0 && (
            <div className="absolute right-3 top-24 z-30 flex max-h-[22vh] flex-col gap-2 overflow-y-auto md:top-3">
              {extraMatchParticipants.map((participant) => {
                const track = findCameraTrack(participant.identity);
                const cameraActive = participant.isCameraEnabled && !!track;
                const isModerator = moderatorIds.includes(participant.identity);
                return (
                  <div
                    key={participant.identity}
                    className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg border border-white/30 bg-zinc-950 shadow-lg"
                  >
                    {cameraActive && track ? (
                      <VideoTrack trackRef={track} className="h-full w-full object-cover" />
                    ) : (
                      <AvatarPlaceholder name={participant.name || "Invité"} />
                    )}
                    <div className="absolute bottom-0 left-0 right-0 bg-black/75 px-1 py-1 text-center">
                      <span className="block truncate text-[8px] text-white">
                        {participant.name || "Invité"}
                      </span>
                      {isModerator && <RoleLabel role="moderator" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="absolute inset-0">
            {hostCameraActive && hostTrack ? (
              <VideoTrack trackRef={hostTrack} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0">
                <AvatarPlaceholder name={hostParticipant?.name || "Hôte du live"} large />
              </div>
            )}
            <div className="absolute bottom-28 left-4 z-10 flex max-w-[90%] items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur">
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
              <span className="max-w-[150px] truncate">{hostParticipant?.name || "Hôte"}</span>
              <RoleLabel role="host" />
            </div>
          </div>

          {guestParticipants.length > 0 && (
            <div className="absolute right-3 top-28 z-20 flex max-h-[48vh] flex-col gap-2 overflow-y-auto">
              {guestParticipants.map((participant) => {
                const track = findCameraTrack(participant.identity);
                const cameraActive = participant.isCameraEnabled && !!track;
                const isModerator = moderatorIds.includes(participant.identity);
                return (
                  <div
                    key={participant.identity}
                    className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl border border-white/30 bg-zinc-950 shadow-lg"
                  >
                    {cameraActive && track ? (
                      <VideoTrack trackRef={track} className="h-full w-full object-cover" />
                    ) : (
                      <AvatarPlaceholder name={participant.name || "Invité"} />
                    )}
                    <div className="absolute bottom-0 left-0 right-0 flex flex-col items-center gap-1 bg-black/75 px-1 py-1">
                      <span className="max-w-full truncate text-[9px] text-white">
                        {participant.name || "Invité"}
                      </span>
                      {isModerator && <RoleLabel role="moderator" />}
                      {!participant.isMicrophoneEnabled && (
                        <MicOff size={10} className="shrink-0 text-red-400" />
                      )}
                    </div>
                    {!cameraActive && (
                      <div className="absolute right-1 top-1 rounded-full bg-black/70 p-1">
                        <CameraOff size={11} className="text-white" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {guestParticipants.length > 0 && (
            <div className="absolute right-3 top-[calc(28vh+8px)] z-20 rounded-full border border-white/20 bg-black/60 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur">
              <UserRound size={11} className="mr-1 inline" />
              {guestParticipants.length} participant{guestParticipants.length > 1 ? "s" : ""}
            </div>
          )}
        </>
      )}
    </div>
  );
}
