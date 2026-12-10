
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import {
  Clock3,
  Trophy,
  Play,
  Square,
  Loader2,
  Users,
  Search,
  Radio,
  X,
  Check,
  RefreshCw,
  Zap,
} from "lucide-react";

type Profile = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

type AcceptedGuest = {
  id: string;
  invitee_id: string;
  profile: Profile | null;
};

type Candidate = {
  id: string;
  host_id: string;
  title: string | null;
  viewer_count: number | null;
  profile: Profile | null;
};

type LiveMatch = {
  id: string;
  host_id: string;
  opponent_id: string | null;
  mode: string | null;
  team_a_score: number | null;
  team_b_score: number | null;
  match_status: "none" | "active" | "finished" | "cancelled";
  match_started_at: string | null;
  match_ends_at: string | null;
  match_duration_seconds: number;
};

type Props = {
  liveId: string;
  currentUserId: string | null;
  isHost: boolean;
};

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);

  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(
    safe % 60
  ).padStart(2, "0")}`;
}

export function BoxingGloves() {
  return (
    <svg
      viewBox="0 0 64 44"
      width="38"
      height="28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Gants de boxe bleu et rouge"
    >
      {/* Gant bleu */}
      <path
        d="M5 27.5C2.5 24.8 2.2 20.4 4.2 16.8L9.5 7.5C11.2 4.5 14.8 3.4 17.8 5.2C20.5 6.8 21.5 10.1 20.2 13L18.2 17.1L23.8 13.7C27 11.8 31.1 13.1 32.4 16.6C33.4 19.3 32.2 22.2 29.8 23.8L19.1 31.1C16.1 33.2 12.2 33.4 9.1 31.5L5 27.5Z"
        fill="#168BFF"
        stroke="#B9E1FF"
        strokeWidth="1.5"
      />
      <path
        d="M6.5 28.5L5.2 37.5C5 39.3 6.4 40.8 8.2 40.8H19.5C21.2 40.8 22.6 39.5 22.6 37.8V30"
        fill="#0756C8"
        stroke="#B9E1FF"
        strokeWidth="1.5"
      />
      <path
        d="M8 34H20"
        stroke="#8CCAFF"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Gant rouge */}
      <path
        d="M59 27.5C61.5 24.8 61.8 20.4 59.8 16.8L54.5 7.5C52.8 4.5 49.2 3.4 46.2 5.2C43.5 6.8 42.5 10.1 43.8 13L45.8 17.1L40.2 13.7C37 11.8 32.9 13.1 31.6 16.6C30.6 19.3 31.8 22.2 34.2 23.8L44.9 31.1C47.9 33.2 51.8 33.4 54.9 31.5L59 27.5Z"
        fill="#F12D43"
        stroke="#FFC0C8"
        strokeWidth="1.5"
      />
      <path
        d="M57.5 28.5L58.8 37.5C59 39.3 57.6 40.8 55.8 40.8H44.5C42.8 40.8 41.4 39.5 41.4 37.8V30"
        fill="#B90F2A"
        stroke="#FFC0C8"
        strokeWidth="1.5"
      />
      <path
        d="M56 34H44"
        stroke="#FF9AA6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function LiveMatchPanel({
  liveId,
  currentUserId,
  isHost,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const autoFinishStarted = useRef(false);
  const countdownStarted = useRef(false);

  const [live, setLive] = useState<LiveMatch | null>(null);
  const [guests, setGuests] = useState<AcceptedGuest[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selectedGuest, setSelectedGuest] = useState("");
  const [selectedCandidate, setSelectedCandidate] = useState("");
  const [duration, setDuration] = useState(300);
  const [remaining, setRemaining] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchingLives, setSearchingLives] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [sendingId, setSendingId] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [autoSearching, setAutoSearching] = useState(false);
  const [autoMessage, setAutoMessage] = useState("");
  const [matchCountdown, setMatchCountdown] = useState(0);

  useEffect(() => {
    const openMatch = () => {
      setOpen(true);
      setError("");
      setNotice("");
    };

    window.addEventListener("moshi-open-match", openMatch);
    return () => window.removeEventListener("moshi-open-match", openMatch);
  }, []);

  const loadLive = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("lives")
      .select(
        "id,host_id,opponent_id,mode,team_a_score,team_b_score,match_status,match_started_at,match_ends_at,match_duration_seconds"
      )
      .eq("id", liveId)
      .maybeSingle();

    if (queryError) {
      console.error("Chargement Match Live :", queryError);
      setError(queryError.message);
      setLoading(false);
      return;
    }

    if (data) setLive(data as LiveMatch);
    setLoading(false);
  }, [liveId, supabase]);

  const loadAcceptedGuests = useCallback(async () => {
    if (!currentUserId || !isHost) return;

    const { data, error: queryError } = await supabase
      .from("live_invitations")
      .select("id,invitee_id")
      .eq("live_id", liveId)
      .eq("inviter_id", currentUserId)
      .eq("status", "accepted");

    if (queryError) {
      console.error("Invités acceptés :", queryError);
      return;
    }

    const invitations = data || [];

    if (!invitations.length) {
      setGuests([]);
      setSelectedGuest("");
      return;
    }

    const ids = invitations.map((item) => item.invitee_id);

    const { data: profiles } = await supabase
      .from("profiles")
      .select("id,username,full_name,avatar_url")
      .in("id", ids);

    const accepted = invitations.map((item) => ({
      ...item,
      profile:
        (profiles || []).find(
          (profile) => profile.id === item.invitee_id
        ) || null,
    }));

    setGuests(accepted);

    setSelectedGuest((previous) =>
      accepted.some((guest) => guest.invitee_id === previous)
        ? previous
        : ""
    );
  }, [currentUserId, isHost, liveId, supabase]);

  const loadCandidates = useCallback(async () => {
    if (!currentUserId || !isHost) return;

    setSearchingLives(true);

    try {
      const { data, error: queryError } = await supabase
        .from("lives")
        .select("id,host_id,title,viewer_count")
        .eq("status", "live")
        .neq("host_id", currentUserId)
        .neq("id", liveId)
        .order("created_at", { ascending: false })
        .limit(40);

      if (queryError) throw queryError;

      const lives = data || [];

      if (!lives.length) {
        setCandidates([]);
        return;
      }

      const ids = [...new Set(lives.map((item) => item.host_id))];

      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .in("id", ids);

      if (profileError) throw profileError;

      setCandidates(
        lives.map((item) => ({
          ...item,
          profile:
            (profiles || []).find(
              (profile) => profile.id === item.host_id
            ) || null,
        }))
      );
    } catch (err) {
      console.error("Recherche de diffuseurs :", err);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les lives."
      );
    } finally {
      setSearchingLives(false);
    }
  }, [currentUserId, isHost, liveId, supabase]);

  useEffect(() => {
    void loadLive();
    void loadAcceptedGuests();

    const channel = supabase
      .channel(`live-match-${liveId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lives",
          filter: `id=eq.${liveId}`,
        },
        (payload) => setLive(payload.new as LiveMatch)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_invitations",
          filter: `live_id=eq.${liveId}`,
        },
        () => {
          void loadAcceptedGuests();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [liveId, supabase, loadLive, loadAcceptedGuests]);

  useEffect(() => {
    if (!open || !isHost) return;

    void loadCandidates();
    void loadAcceptedGuests();

    const refresh = window.setInterval(() => {
      void loadCandidates();
      void loadAcceptedGuests();
    }, 12000);

    return () => window.clearInterval(refresh);
  }, [open, isHost, loadCandidates, loadAcceptedGuests]);

  useEffect(() => {
    if (!autoSearching || !currentUserId) return;

    let cancelled = false;

    const checkQueue = async () => {
      const { data, error: queryError } = await supabase
        .from("live_matchmaking_queue")
        .select("status,invitation_id")
        .eq("user_id", currentUserId)
        .maybeSingle();

      if (cancelled || queryError || !data) return;

      if (data.status === "matched" && data.invitation_id) {
        setAutoSearching(false);
        setAutoMessage(
          "Un diffuseur a été trouvé ! Invitation envoyée. En attente de sa réponse."
        );
        void loadAcceptedGuests();
      } else if (data.status === "cancelled") {
        setAutoSearching(false);
        setAutoMessage("Recherche terminée.");
      }
    };

    void checkQueue();

    const interval = window.setInterval(checkQueue, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [autoSearching, currentUserId, supabase, loadAcceptedGuests]);

  useEffect(() => {
    if (live?.match_status !== "active") {
      countdownStarted.current = false;
      setMatchCountdown(0);
      return;
    }
    if (countdownStarted.current) return;
    countdownStarted.current = true;
    setMatchCountdown(3);
    let value = 3;
    const timer = window.setInterval(() => {
      value -= 1;
      setMatchCountdown(value > 0 ? value : 0);
      if (value <= 0) window.clearInterval(timer);
    }, 850);
    return () => window.clearInterval(timer);
  }, [live?.match_status]);

  useEffect(() => {
    if (
      !live ||
      live.match_status !== "active" ||
      !live.match_ends_at
    ) {
      setRemaining(0);
      return;
    }

    const update = () => {
      const end = new Date(live.match_ends_at!).getTime();

      setRemaining(
        Math.max(0, Math.ceil((end - Date.now()) / 1000))
      );
    };

    update();

    const interval = window.setInterval(update, 1000);

    return () => window.clearInterval(interval);
  }, [live?.match_status, live?.match_ends_at]);

  const finishMatch = useCallback(
    async (automatic = false) => {
      if (processing || !isHost) return;

      setProcessing(true);
      setError("");

      try {
        const { error: rpcError } = await supabase.rpc(
          "finish_live_match",
          { p_live_id: liveId }
        );

        if (rpcError) throw rpcError;

        await loadLive();
      } catch (err) {
        console.error("Fin du Match Live :", err);

        setError(
          err instanceof Error
            ? err.message
            : "Impossible de terminer le duel."
        );

        if (automatic) autoFinishStarted.current = false;
      } finally {
        setProcessing(false);
      }
    },
    [isHost, liveId, loadLive, processing, supabase]
  );

  useEffect(() => {
    if (
      !isHost ||
      !live ||
      live.match_status !== "active" ||
      remaining > 0 ||
      processing ||
      autoFinishStarted.current
    ) {
      return;
    }

    autoFinishStarted.current = true;
    void finishMatch(true);
  }, [isHost, live, remaining, processing, finishMatch]);

  const sendMatchInvitation = async (candidate: Candidate) => {
    if (!currentUserId || sendingId) return;

    setSendingId(candidate.host_id);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/live/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          live_id: liveId,
          invitee_id: candidate.host_id,
          invitation_type: "match",
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result?.error || `Invitation impossible (HTTP ${response.status}).`);
      }

      setNotice(
        `Invitation Match envoyée à ${
          candidate.profile?.full_name ||
          candidate.profile?.username ||
          "ce diffuseur"
        }.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erreur d'invitation."
      );
    } finally {
      setSendingId("");
    }
  };

  const startAutomaticSearch = async () => {
    if (processing || !currentUserId) return;

    setProcessing(true);
    setError("");
    setAutoMessage("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "join_live_matchmaking",
        { p_live_id: liveId }
      );

      if (rpcError) throw rpcError;

      if (data?.status === "matched") {
        setAutoSearching(false);
        setAutoMessage(
          "Un diffuseur a été trouvé ! Invitation envoyée. En attente de sa réponse."
        );
      } else {
        setAutoSearching(true);
        setAutoMessage(
          "Recherche en cours… Moshi cherche un autre diffuseur disponible."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de lancer la recherche automatique."
      );
    } finally {
      setProcessing(false);
    }
  };

  const stopAutomaticSearch = async () => {
    setProcessing(true);

    try {
      const { error: rpcError } = await supabase.rpc(
        "leave_live_matchmaking"
      );

      if (rpcError) throw rpcError;

      setAutoSearching(false);
      setAutoMessage("Recherche annulée.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Annulation impossible."
      );
    } finally {
      setProcessing(false);
    }
  };

  const startMatch = async () => {
    if (!selectedGuest || processing) return;

    setProcessing(true);
    setError("");

    try {
      const { error: rpcError } = await supabase.rpc(
        "start_live_match",
        {
          p_live_id: liveId,
          p_opponent_id: selectedGuest,
          p_duration_seconds: duration,
        }
      );

      if (rpcError) throw rpcError;

      autoFinishStarted.current = false;
      await loadLive();
      setOpen(false);
    } catch (err) {
      console.error("Démarrage Match Live :", err);

      setError(
        err instanceof Error
          ? err.message
          : "Impossible de démarrer le Match Live."
      );
    } finally {
      setProcessing(false);
    }
  };

  if (loading || !live) {
    if (loading) return null;

    return (
      <div className="pointer-events-auto fixed bottom-24 left-3 right-3 z-40 mx-auto max-w-md rounded-xl bg-black/80 p-3 text-xs text-red-300">
        {error || "Impossible de charger le Match Live."}
      </div>
    );
  }

  const active = live.match_status === "active";

  const opponent = guests.find(
    (guest) => guest.invitee_id === live.opponent_id
  );

  const opponentName =
    opponent?.profile?.full_name ||
    opponent?.profile?.username ||
    "Adversaire";

  const hostScore = Number(live.team_a_score || 0);
  const opponentScore = Number(live.team_b_score || 0);

  const winner =
    hostScore > opponentScore
      ? "Équipe A"
      : opponentScore > hostScore
      ? opponentName
      : "Égalité";

  const filteredCandidates = candidates.filter((candidate) => {
    const term = search.trim().toLowerCase();

    if (!term) return true;

    return (
      (candidate.profile?.full_name || "")
        .toLowerCase()
        .includes(term) ||
      (candidate.profile?.username || "")
        .toLowerCase()
        .includes(term) ||
      (candidate.title || "").toLowerCase().includes(term)
    );
  });

  return (
    <>
    <style jsx global>{`
      @keyframes battleCount {
        0% { transform: scale(2.6) rotate(-12deg); opacity: 0; }
        35% { transform: scale(1) rotate(0); opacity: 1; }
        80% { transform: scale(0.92); opacity: 1; }
        100% { transform: scale(0.65); opacity: 0; }
      }
    `}</style>
    <div className="pointer-events-auto fixed bottom-24 left-3 right-3 z-40 mx-auto max-w-md">
      {active ? (
        <>
          <section className="pointer-events-auto fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+88px)] z-40 mx-auto max-w-md text-white">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-black/55 shadow-[0_0_24px_rgba(139,92,246,0.12)] backdrop-blur-xl">
              <div className="relative flex h-12 items-center justify-between px-3">
                <div className="flex min-w-0 items-center gap-2"><span className="text-lg font-black tabular-nums text-moshi-pink">{hostScore.toLocaleString("fr-FR")}</span><span className="max-w-[70px] truncate text-[10px] font-bold text-fuchsia-100/80">ÉQUIPE A</span></div>
                <div className={`absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-black tabular-nums shadow-lg ${remaining <= 10 ? "animate-pulse border-red-300/60 bg-red-600 text-white" : "border-white/20 bg-zinc-950/95 text-white"}`}><Clock3 size={12} />{formatTime(remaining)}</div>
                <div className="flex min-w-0 items-center justify-end gap-2"><span className="max-w-[80px] truncate text-right text-[10px] font-bold text-sky-100/80">{opponentName}</span><span className="text-lg font-black tabular-nums text-sky-200">{opponentScore.toLocaleString("fr-FR")}</span></div>
              </div>
              <div className="relative h-2 overflow-hidden bg-white/10">
                <div className="absolute inset-y-0 left-0 bg-gradient-to-r from-moshi-purple via-moshi-pink to-moshi-pink transition-[width] duration-500 ease-out" style={{width:`${hostScore+opponentScore>0?(hostScore/(hostScore+opponentScore))*100:50}%`}} />
                <div className="absolute inset-y-0 right-0 bg-gradient-to-l from-blue-600 to-moshi-blue transition-[width] duration-500 ease-out" style={{width:`${hostScore+opponentScore>0?(opponentScore/(hostScore+opponentScore))*100:50}%`}} />
                <div className="absolute inset-y-[-3px] z-10 w-1 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_4px_rgba(255,255,255,0.65)]" style={{left:`${hostScore+opponentScore>0?(hostScore/(hostScore+opponentScore))*100:50}%`,transition:"left 450ms ease-out"}} />
              </div>
            </div>
            <div className="mt-1 flex items-center justify-between px-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white/55"><span className="text-moshi-pink/80">Top donateurs · équipe A</span><span className="text-sky-200/80">Top donateurs · équipe B</span></div>
            <div className="mt-1 flex items-center justify-between gap-3">
              {[0,1].map(side=><div key={side} className="flex items-center gap-1.5">{[0,1,2].map(rank=><div key={rank} className="flex flex-col items-center"><div className={`flex h-7 w-7 items-center justify-center rounded-full border text-[10px] ${side===0?"border-moshi-pink/30 bg-moshi-pink/15":"border-moshi-blue/30 bg-moshi-blue/15"}`}>{rank===0?"👑":rank===1?"🥈":"🥉"}</div><span className="text-[8px] text-white/50">—</span></div>)}</div>)}
            </div>
            {remaining>0&&remaining<=30&&<div className="mt-1 text-center text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-200 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]">⚡ Points x2</div>}
            {remaining===0&&<p className="mt-2 text-center text-[10px] font-semibold text-amber-200">Temps écoulé — fin du duel en cours</p>}
            {error&&<p className="mt-2 rounded-lg bg-red-500/10 p-2 text-xs text-red-300">{error}</p>}
            {isHost&&<button type="button" onClick={()=>void finishMatch(false)} disabled={processing} className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-white/10 py-1.5 text-[10px] font-bold disabled:opacity-50">{processing?<Loader2 size={12} className="animate-spin"/>:<Square size={11}/>} Terminer maintenant</button>}
          </section>
          {matchCountdown>0&&<div className="pointer-events-none fixed inset-0 z-[80] flex items-center justify-center bg-black/45"><div key={matchCountdown} className="animate-[battleCount_850ms_ease-out] text-8xl font-black italic text-white drop-shadow-[0_0_35px_rgba(217,70,239,0.85)]">{matchCountdown}</div></div>}
        </>
      ) : null}

      {open && isHost && !active && (
        <div className="mb-2 flex max-h-[65dvh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1F1F1F] p-3 text-white shadow-2xl">
          <div className="mb-2 flex shrink-0 items-center justify-between">
            <div>
              <h3 className="font-extrabold">
                Trouver un adversaire
              </h3>
              <p className="mt-1 text-[11px] text-white/45">
                Choisis un live ou laisse Moshi chercher.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"
              aria-label="Fermer"
            >
              <X size={16} />
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              autoSearching
                ? void stopAutomaticSearch()
                : void startAutomaticSearch()
            }
            disabled={processing}
            className="mb-2 flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-moshi-pink to-moshi-purple py-3 text-sm font-extrabold disabled:opacity-50"
          >
            {processing ? (
              <Loader2 size={17} className="animate-spin" />
            ) : autoSearching ? (
              <Square size={16} />
            ) : (
              <Zap size={17} />
            )}
            {autoSearching
              ? "Annuler la recherche automatique"
              : "Recherche automatique"}
          </button>

          {autoMessage && (
            <p className="mb-3 rounded-xl bg-moshi-purple/10 p-3 text-xs text-moshi-purple">
              {autoMessage}
            </p>
          )}

          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-white/75">
              <Radio size={15} className="text-red-400" />
              Diffuseurs en direct
            </div>

            <button
              type="button"
              onClick={() => void loadCandidates()}
              disabled={searchingLives}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-white/60"
              aria-label="Actualiser"
            >
              <RefreshCw
                size={15}
                className={searchingLives ? "animate-spin" : ""}
              />
            </button>
          </div>

          <div className="mb-2 flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3">
            <Search size={16} className="text-white/40" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher un diffuseur..."
              className="h-9 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/35"
            />
          </div>

          <div className="mb-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
            {searchingLives ? (
              <div className="flex justify-center py-5">
                <Loader2 size={20} className="animate-spin" />
              </div>
            ) : filteredCandidates.length === 0 ? (
              <p className="py-4 text-center text-xs text-white/45">
                Aucun autre diffuseur en direct pour le moment.
              </p>
            ) : (
              filteredCandidates.map((candidate) => {
                const profile = candidate.profile;

                const name =
                  profile?.full_name ||
                  profile?.username ||
                  "Utilisateur Moshi";

                const selected =
                  selectedCandidate === candidate.host_id;

                return (
                  <div
                    key={candidate.id}
                    className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                      selected
                        ? "border-moshi-pink/50 bg-moshi-pink/10"
                        : "border-white/5 bg-white/[0.04]"
                    }`}
                  >
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-white/10">
                      {profile?.avatar_url ? (
                        <Image
                          src={profile.avatar_url}
                          alt={name}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm font-bold">
                          {name.charAt(0).toUpperCase()}
                        </div>
                      )}

                      <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-[#1F1F1F] bg-red-500" />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCandidate(candidate.host_id)
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-bold">
                        {name}
                      </p>

                      <p className="truncate text-[10px] text-white/45">
                        {candidate.title || "En direct"} ·{" "}
                        {Number(candidate.viewer_count || 0)} spectateur(s)
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void sendMatchInvitation(candidate)
                      }
                      disabled={!!sendingId}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-moshi-pink px-3 py-2 text-[10px] font-bold disabled:opacity-50"
                    >
                      {sendingId === candidate.host_id ? (
                        <Loader2
                          size={13}
                          className="animate-spin"
                        />
                      ) : (
                        <Users size={13} />
                      )}
                      Inviter
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {notice && (
            <p className="mb-3 flex items-center gap-2 rounded-xl bg-green-500/10 p-3 text-xs text-green-300">
              <Check size={15} />
              {notice}
            </p>
          )}

          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-bold text-white/70">
              <Users size={14} />
              Invités ayant accepté
            </label>

            <span className="text-[10px] text-white/40">
              {guests.length} disponible(s)
            </span>
          </div>

          <select
            value={selectedGuest}
            onChange={(event) =>
              setSelectedGuest(event.target.value)
            }
            className="mb-3 w-full rounded-xl border border-white/10 bg-white/10 p-3 text-sm text-white outline-none"
          >
            <option value="" className="bg-[#1F1F1F]">
              Choisir un adversaire accepté
            </option>

            {guests.map((guest) => (
              <option
                key={guest.id}
                value={guest.invitee_id}
                className="bg-[#1F1F1F]"
              >
                {guest.profile?.full_name ||
                  guest.profile?.username ||
                  "Utilisateur"}
              </option>
            ))}
          </select>

          <label className="mb-2 flex items-center gap-2 text-xs text-white/65">
            <Clock3 size={14} />
            Durée du duel
          </label>

          <div className="mb-3 grid grid-cols-3 gap-2">
            {[180, 300, 600].map((seconds) => (
              <button
                key={seconds}
                type="button"
                onClick={() => setDuration(seconds)}
                className={`rounded-xl py-2 text-xs font-bold ${
                  duration === seconds
                    ? "bg-moshi-pink text-white"
                    : "bg-white/10 text-white/65"
                }`}
              >
                {seconds / 60} min
              </button>
            ))}
          </div>

          {error && (
            <p className="mb-3 rounded-xl bg-red-500/10 p-3 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => void startMatch()}
            disabled={!selectedGuest || processing}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-moshi-pink to-moshi-purple py-3 text-sm font-extrabold disabled:opacity-40"
          >
            {processing ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Play size={17} />
            )}
            Lancer le Match Live
          </button>
        </div>
      )}

      {live.match_status === "finished" && (
        <div className="pointer-events-auto fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] left-3 right-3 z-40 mx-auto max-w-md rounded-2xl border border-white/15 bg-black/75 p-4 text-white shadow-xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-center gap-2 text-xs font-bold">
            <Trophy size={16} className="text-yellow-400" />
            Match Live terminé
          </div>

          <div className="grid grid-cols-3 items-center text-center">
            <div>
              <p className="text-[10px] text-white/60">
                Équipe A
              </p>
              <p className="text-lg font-black text-moshi-pink">
                {hostScore}
              </p>
            </div>

            <div className="text-[10px] font-bold text-white/50">
              VS
            </div>

            <div>
              <p className="truncate text-[10px] text-white/60">
                {opponentName}
              </p>
              <p className="text-lg font-black text-moshi-purple">
                {opponentScore}
              </p>
            </div>
          </div>

          <p className="mt-2 text-center text-xs font-bold text-yellow-300">
            {winner === "Égalité"
              ? "Match nul"
              : `Vainqueur : ${winner}`}
          </p>
        </div>
      )}
    </div>
    </>
  );
}
