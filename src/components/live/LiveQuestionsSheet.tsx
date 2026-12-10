"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { HelpCircle, Pin, X } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { cn } from "@/lib/utils";

type Question = {
  id: string;
  userId: string;
  name: string;
  avatar: string | null;
  content: string;
  answered: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  supabase: SupabaseClient;
  liveId: string;
  currentUserId: string | null;
  isHost: boolean;
  /** Épingle la question en haut du chat. */
  onPin: (question: { id: string; userId: string; name: string; avatar: string | null; text: string }) => void;
};

/** Spectateur : poser une question. Hôte : voir les questions, les épingler, les marquer comme répondues. */
export default function LiveQuestionsSheet({ open, onClose, supabase, liveId, currentUserId, isHost, onPin }: Props) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("live_questions")
      .select("id,user_id,content,answered,created_at")
      .eq("live_id", liveId)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error || !data) {
      if (error) console.error("Chargement des questions :", error);
      return;
    }
    const ids = Array.from(new Set(data.map((row) => row.user_id)));
    const { data: profiles } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,avatar_url").in("id", ids)
      : { data: [] as Array<{ id: string; username?: string | null; full_name?: string | null; avatar_url?: string | null }> };
    const map = new Map((profiles || []).map((profile) => [profile.id, profile]));
    setQuestions(
      data.map((row) => {
        const profile = map.get(row.user_id);
        return {
          id: row.id,
          userId: row.user_id,
          name: profile?.full_name || profile?.username || "Spectateur",
          avatar: profile?.avatar_url || null,
          content: row.content,
          answered: !!row.answered,
        };
      })
    );
  }, [supabase, liveId]);

  useEffect(() => {
    if (!open || !isHost) return;
    setLoading(true);
    void load().finally(() => setLoading(false));
    const channel = supabase
      .channel(`live-questions-${liveId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "live_questions", filter: `live_id=eq.${liveId}` }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [open, isHost, liveId, supabase, load]);

  const pending = useMemo(() => questions.filter((q) => !q.answered), [questions]);
  const answered = useMemo(() => questions.filter((q) => q.answered), [questions]);

  if (!open) return null;

  const send = async () => {
    const content = text.trim().slice(0, 200);
    if (!content || !currentUserId || sending) return;
    setSending(true);
    try {
      // Vérifier la session réelle avant l'INSERT : currentUserId est une
      // valeur d'interface et ne doit jamais remplacer l'identité JWT.
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== currentUserId) {
        throw new Error("Ta session a expiré. Reconnecte-toi pour poser une question.");
      }

      const { error } = await supabase.from("live_questions").insert({
        live_id: liveId,
        user_id: user.id,
        content,
      });
      if (error) {
        console.error("Envoi de la question :", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        });
        if (error.code === "42501") {
          throw new Error("L'envoi des questions est temporairement bloqué par les permissions du direct. Réessaie après actualisation.");
        }
        throw new Error(error.message || "La question n’a pas pu être envoyée.");
      }

      setText("");
      setSent(true);
      window.setTimeout(() => setSent(false), 2500);
    } catch (error) {
      console.error("Envoi question live impossible :", error);
      alert(error instanceof Error ? error.message : "La question n’a pas pu être envoyée.");
    } finally {
      setSending(false);
    }
    setText("");
    setSent(true);
    window.setTimeout(() => setSent(false), 2500);
  };

  const markAnswered = async (question: Question, value: boolean) => {
    setQuestions((previous) => previous.map((q) => (q.id === question.id ? { ...q, answered: value } : q)));
    const { error } = await supabase.from("live_questions").update({ answered: value }).eq("id", question.id);
    if (error) {
      console.error("Mise à jour de la question :", error);
      void load();
    }
  };

  const renderQuestion = (q: Question) => (
    <div key={q.id} className={cn("rounded-2xl bg-white/[0.05] p-3", q.answered && "opacity-60")}>
      <div className="flex items-center gap-2">
        <span className="relative block h-7 w-7 shrink-0 overflow-hidden rounded-full bg-zinc-800">
          {q.avatar ? <Image src={q.avatar} alt={q.name} fill className="object-cover" unoptimized /> : <span className="flex h-full items-center justify-center text-[10px] font-bold">{q.name.charAt(0).toUpperCase()}</span>}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-bold text-white/70">{q.name}</span>
      </div>
      <p className="mt-2 break-words text-sm">{q.content}</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => { onPin({ id: q.id, userId: q.userId, name: q.name, avatar: q.avatar, text: q.content }); onClose(); }} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold">
          <Pin size={12} /> Épingler
        </button>
        <button type="button" onClick={() => void markAnswered(q, !q.answered)} className="rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold">
          {q.answered ? "Rouvrir" : "Marquer répondue"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="absolute inset-0 z-[85] flex items-end bg-black/65" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Questions"
        data-no-heart
        className="flex max-h-[80dvh] w-full flex-col rounded-t-3xl border-t border-white/10 bg-zinc-950 p-5 pb-[max(env(safe-area-inset-bottom),24px)] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle size={19} />
            <h2 className="text-lg font-extrabold">{isHost ? "Questions des spectateurs" : "Poser une question"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
            <X size={17} />
          </button>
        </div>

        {isHost ? (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {loading ? (
              <p className="py-8 text-center text-sm text-white/60">Chargement…</p>
            ) : questions.length === 0 ? (
              <p className="rounded-2xl bg-white/5 p-5 text-center text-sm text-white/60">Aucune question pour l’instant.</p>
            ) : (
              <>
                {pending.map(renderQuestion)}
                {answered.length > 0 && <p className="pt-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white/40">Déjà répondues</p>}
                {answered.map(renderQuestion)}
              </>
            )}
          </div>
        ) : (
          <div>
            <p className="mb-3 text-xs text-white/55">Ta question est envoyée à l’hôte, qui pourra l’épingler et y répondre en direct.</p>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={200}
              rows={3}
              placeholder="Ta question…"
              className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.06] p-3 text-sm text-white outline-none placeholder:text-white/40"
            />
            <div className="mt-1 text-right text-[10px] text-white/40">{text.length}/200</div>
            <button
              type="button"
              disabled={!text.trim() || sending || !currentUserId}
              onClick={() => void send()}
              className="mt-2 w-full rounded-full bg-moshi-gradient py-3.5 text-sm font-extrabold disabled:opacity-40"
            >
              {sending ? "Envoi…" : sent ? "Question envoyée ✓" : "Envoyer la question"}
            </button>
            {!currentUserId && <p className="mt-2 text-center text-[11px] text-white/50">Connecte-toi pour poser une question.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
