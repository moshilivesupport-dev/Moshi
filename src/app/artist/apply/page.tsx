"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Music2, Sparkles, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function ArtistApplicationPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState("none");
  const [stageName, setStageName] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [portfolio, setPortfolio] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/auth/login"); return; }
      const { data, error: profileError } = await supabase.from("profiles").select("role,artist_status,username,full_name").eq("id", user.id).maybeSingle();
      if (!active) return;
      if (profileError) { setError("Impossible de charger ton profil."); setLoading(false); return; }
      if (data?.role === "admin") {
        router.replace("/settings");
        return;
      }
      setStatus(data?.artist_status || "none");
      setStageName(data?.full_name || data?.username || "");
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router, supabase]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const urls = portfolio.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (urls.length > 5 || urls.some(value => !/^https:\/\//i.test(value))) {
      setError("Ajoute au maximum 5 liens valides commençant par https://.");
      return;
    }
    setSubmitting(true); setError(""); setSuccess("");
    try {
      const { error: rpcError } = await supabase.rpc("submit_artist_conversion_request", {
        p_stage_name: stageName.trim(),
        p_genre: genre.trim(),
        p_description: description.trim(),
        p_portfolio_urls: urls,
        p_social_links: {},
      });
      if (rpcError) throw rpcError;
      setStatus("pending");
      setSuccess("Ta demande Artiste a été transmise à l’équipe Moshi pour examen.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d’envoyer la demande.");
    } finally { setSubmitting(false); }
  }

  if (loading) return <main className="flex min-h-[100dvh] items-center justify-center bg-[#080b12] text-white"><Loader2 className="mr-2 animate-spin"/>Chargement…</main>;

  return (
    <main className="min-h-[100dvh] bg-[#080b12] px-4 py-7 pb-12 text-white">
      <div className="mx-auto max-w-xl">
        <Link href="/profile/me" className="mb-6 inline-flex items-center gap-2 text-sm text-white/60"><ArrowLeft size={17}/> Retour au profil</Link>
        <header className="mb-6 flex items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-pink-500/20 via-violet-500/20 to-sky-500/20 p-3 text-pink-300"><Music2 size={27}/></div>
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-pink-300">Moshi Creators</p><h1 className="text-2xl font-black">Devenir Artiste</h1><p className="mt-1 text-sm text-white/55">Fais découvrir tes créations, tes sons et tes lives.</p></div>
        </header>
        {status === "approved" ? <div className="rounded-2xl border border-pink-300/20 bg-white/[.04] p-5"><Sparkles className="mb-3 text-pink-300"/><h2 className="font-bold">Ton profil Artiste est activé</h2><p className="mt-1 text-sm text-white/60">Le badge Artiste est visible sur ton profil et tes créations peuvent apparaître dans l’espace Artiste.</p></div>
        : status === "pending" ? <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[.06] p-5"><p className="font-bold text-amber-200">Demande en cours d’examen</p><p className="mt-2 text-sm text-white/65">L’équipe Moshi examine ton dossier. Tu pourras retrouver le statut de ta demande ici.</p></div>
        : <>
          {status === "rejected" && <p className="mb-4 rounded-xl bg-white/[.05] p-3 text-sm text-white/65">Ta précédente demande n’a pas été approuvée. Tu peux envoyer une nouvelle candidature corrigée.</p>}
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-semibold">Nom d’artiste<input required minLength={2} maxLength={100} value={stageName} onChange={e=>setStageName(e.target.value)} placeholder="Ton nom de scène" className="mt-2 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-3 outline-none focus:border-pink-400"/></label>
            <label className="block text-sm font-semibold">Domaine artistique<input required minLength={2} maxLength={80} value={genre} onChange={e=>setGenre(e.target.value)} placeholder="Musique, danse, humour, cinéma, mode…" className="mt-2 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-3 outline-none focus:border-pink-400"/></label>
            <label className="block text-sm font-semibold">Présentation<textarea required minLength={20} maxLength={2000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Présente ton parcours, tes créations et tes projets…" className="mt-2 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-3 outline-none focus:border-pink-400"/></label>
            <label className="block text-sm font-semibold">Portfolio (5 liens maximum)<textarea rows={4} value={portfolio} onChange={e=>setPortfolio(e.target.value)} placeholder={"Un lien https:// par ligne"} className="mt-2 w-full rounded-xl border border-white/10 bg-white/[.05] px-3 py-3 outline-none focus:border-pink-400"/></label>
            {error && <p role="alert" className="flex gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle size={17}/>{error}</p>}
            {success && <p role="status" className="flex gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300"><CheckCircle2 size={17}/>{success}</p>}
            <button disabled={submitting} className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-pink-500 via-violet-500 to-sky-500 py-3.5 font-extrabold disabled:opacity-50">{submitting?<Loader2 className="animate-spin"/>:<Sparkles size={18}/>}Envoyer ma candidature</button>
            <p className="text-center text-xs text-white/40">Le badge Artiste est attribué uniquement après validation par l’administration.</p>
          </form>
        </>}
        {error && status !== "none" && <p role="alert" className="mt-4 text-sm text-red-300">{error}</p>}
        {success && status === "approved" && <p role="status" className="mt-4 text-sm text-emerald-300">{success}</p>}
      </div>
    </main>
  );
}
