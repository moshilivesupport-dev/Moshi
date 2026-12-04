"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Eye, Heart, MessageCircle, Share2, Loader2, CalendarDays } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type VideoStats = {
  id: string;
  user_id: string;
  caption: string | null;
  view_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  share_count: number | null;
  created_at: string;
};

const number = (value: number | null) => new Intl.NumberFormat("fr-FR").format(Math.max(0, Number(value) || 0));

export default function VideoAnalyticsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [video, setVideo] = useState<VideoStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [{ data: auth, error: authError }, { data, error: videoError }] = await Promise.all([
          supabase.auth.getUser(),
          supabase.from("videos")
            .select("id,user_id,caption,view_count,like_count,comment_count,share_count,created_at")
            .eq("id", params.id)
            .maybeSingle(),
        ]);
        if (authError || !auth.user) {
          router.replace("/auth/login");
          return;
        }
        if (videoError) throw videoError;
        if (!data) throw new Error("Cette vidéo est introuvable.");
        if (data.user_id !== auth.user.id) {
          throw new Error("Seul le propriétaire de cette vidéo peut consulter ses statistiques.");
        }
        if (active) setVideo(data as VideoStats);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Impossible de charger les statistiques.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [params.id, router, supabase]);

  const metrics = [
    { label: "Vues", value: video?.view_count, icon: Eye },
    { label: "J'aime", value: video?.like_count, icon: Heart },
    { label: "Commentaires", value: video?.comment_count, icon: MessageCircle },
    { label: "Partages", value: video?.share_count, icon: Share2 },
  ];

  return (
    <main className="min-h-[100dvh] bg-[#F7F5FB] px-4 pb-12 pt-[calc(env(safe-area-inset-top)+14px)] text-[#1E1B4B]">
      <header className="mx-auto flex w-full max-w-lg items-center gap-3 pb-5">
        <Link href="/profile" aria-label="Retour au profil" className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm"><ArrowLeft size={20}/></Link>
        <div>
          <h1 className="text-lg font-extrabold">Statistiques de la vidéo</h1>
          <p className="text-xs text-gray-500">Performances de ta publication</p>
        </div>
      </header>
      <section className="mx-auto w-full max-w-lg">
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="animate-spin text-violet-600" size={30}/></div>
        ) : error ? (
          <div role="alert" className="rounded-2xl bg-white p-5 text-sm text-rose-600">{error}</div>
        ) : video ? (
          <>
            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <p className="text-sm font-semibold text-gray-500">Publication</p>
              <p className="mt-2 line-clamp-3 text-sm font-bold">{video.caption || "Vidéo sans description"}</p>
              <p className="mt-3 flex items-center gap-2 text-xs text-gray-400"><CalendarDays size={14}/>{new Date(video.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</p>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {metrics.map(({label,value,icon:Icon}) => (
                <div key={label} className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="flex items-center gap-2 text-violet-600"><Icon size={18}/><span className="text-xs font-semibold text-gray-500">{label}</span></div>
                  <p className="mt-3 text-2xl font-extrabold tabular-nums">{number(value ?? 0)}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 rounded-2xl bg-white p-4 text-xs leading-5 text-gray-500">Les chiffres affichés correspondent aux compteurs enregistrés par Moshi. Ils se mettent à jour au fil des interactions.</p>
          </>
        ) : null}
      </section>
    </main>
  );
}
