"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Store, Upload, X, Loader2, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const CATEGORIES = ["Vêtements et accessoires", "Beauté et cosmétiques", "Téléphones et électronique", "Maison et décoration", "Alimentation et boissons", "Santé et bien-être", "Artisanat et créations", "Services", "Autre"];

export default function SellerApplicationPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [shopName, setShopName] = useState("");
  const [description, setDescription] = useState("");
  const [country, setCountry] = useState("Togo");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [products, setProducts] = useState("");
  const [source, setSource] = useState("");
  const [legalConfirmed, setLegalConfirmed] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !user) {
        router.replace("/auth/login");
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("role,seller_status,country,city").eq("id", user.id).maybeSingle();
      if (!active) return;
      if (profile?.role === "vendeur" || profile?.role === "admin" || profile?.seller_status === "approved") {
        router.replace("/seller");
        return;
      }
      if (profile?.seller_status === "pending") {
        router.replace("/settings");
        return;
      }
      if (profile?.country) setCountry(profile.country);
      if (profile?.city) setCity(profile.city);
      setUserId(user.id);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [router, supabase]);

  function chooseFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    if (files.length + incoming.length > 4) {
      setError("Tu peux joindre au maximum 4 photos.");
      return;
    }
    if (incoming.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("Chaque photo doit être une image de 5 Mo maximum.");
      return;
    }
    setError("");
    setFiles(previous => [...previous, ...incoming]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || submitting) return;
    if (!legalConfirmed) {
      setError("Confirme d'abord que les produits respectent les règles de Moshi et les lois applicables.");
      return;
    }
    if (!shopName.trim() || !description.trim() || !country.trim() || !city.trim() || !category || !products.trim()) {
      setError("Remplis tous les champs obligatoires.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");
    const uploadedPaths: string[] = [];
    try {
      const imageUrls: string[] = [];
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80);
        const path = `${userId}/seller-applications/${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from("product-images").upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        const { data } = supabase.storage.from("product-images").getPublicUrl(path);
        imageUrls.push(data.publicUrl);
      }

      const { error: rpcError } = await supabase.rpc("submit_seller_conversion_request", {
        p_shop_name: shopName.trim(),
        p_business_description: description.trim(),
        p_country: country.trim(),
        p_city: city.trim(),
        p_category: category,
        p_products_description: products.trim(),
        p_product_source: source.trim() || null,
        p_sample_product_images: imageUrls,
        p_legal_compliance_confirmed: legalConfirmed,
      });
      if (rpcError) throw rpcError;

      setSuccess("Ta candidature a été envoyée. L'administration examinera les informations et les produits proposés avant toute activation.");
      setTimeout(() => router.replace("/settings"), 1800);
    } catch (err) {
      if (uploadedPaths.length) {
        await supabase.storage.from("product-images").remove(uploadedPaths).catch(() => undefined);
      }
      setError(err instanceof Error ? err.message : "Impossible d'envoyer la candidature. Réessaie.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <main className="flex min-h-[100dvh] items-center justify-center bg-[#080b12] text-gray-300"><Loader2 className="mr-2 animate-spin" />Chargement…</main>;

  return (
    <main className="min-h-[100dvh] bg-[#080b12] px-4 py-6 text-white">
      <div className="mx-auto max-w-2xl">
        <Link href="/settings" className="mb-5 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white"><ArrowLeft size={17} /> Retour aux paramètres</Link>
        <header className="mb-6 flex items-center gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-pink-500/20 via-purple-500/20 to-blue-500/20 p-3 text-pink-300"><Store size={25} /></div>
          <div><h1 className="text-2xl font-extrabold">Candidature vendeur</h1><p className="mt-1 text-sm text-gray-400">Présente ta boutique et les produits que tu souhaites vendre sur Moshi.</p></div>
        </header>

        {error && <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"><AlertCircle size={18} className="mt-0.5 shrink-0" />{error}</div>}
        {success && <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-300"><CheckCircle2 size={18} className="mt-0.5 shrink-0" />{success}</div>}

        <form onSubmit={submit} className="space-y-5">
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#111722] p-4 sm:p-5">
            <div><h2 className="font-bold">1. Informations de la boutique</h2><p className="mt-1 text-xs text-gray-400">Ces informations permettront d'identifier ton activité.</p></div>
            <Field label="Nom de la boutique *"><input value={shopName} onChange={e => setShopName(e.target.value)} maxLength={100} required placeholder="Ex. : La Boutique de Nana" className={inputClass} /></Field>
            <Field label="Description de l'activité *"><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1500} required rows={3} placeholder="Décris ce que fait ta boutique et les services proposés…" className={inputClass} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Pays *"><input value={country} onChange={e => setCountry(e.target.value)} maxLength={80} required className={inputClass} /></Field>
              <Field label="Ville *"><input value={city} onChange={e => setCity(e.target.value)} maxLength={100} required placeholder="Ex. : Lomé" className={inputClass} /></Field>
            </div>
            <Field label="Catégorie principale *"><select value={category} onChange={e => setCategory(e.target.value)} className={inputClass}>{CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></Field>
          </section>

          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#111722] p-4 sm:p-5">
            <div><h2 className="font-bold">2. Produits à vendre</h2><p className="mt-1 text-xs text-gray-400">Sois précis pour que l'équipe puisse contrôler la conformité.</p></div>
            <Field label="Liste et description des produits *"><textarea value={products} onChange={e => setProducts(e.target.value)} maxLength={3000} required rows={5} placeholder="Indique les noms des produits, leur usage, leur composition si nécessaire, les marques et les types de produits…" className={inputClass} /></Field>
            <Field label="Origine / provenance des produits"><textarea value={source} onChange={e => setSource(e.target.value)} maxLength={500} rows={2} placeholder="Fabricant, fournisseur, production personnelle, importation…" className={inputClass} /></Field>
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-200">Photos d'exemple (4 maximum, 5 Mo par photo)</label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-black/20 px-4 py-5 text-sm text-gray-300 hover:border-purple-400">
                <Upload size={18} /> Ajouter des photos
                <input type="file" accept="image/*" multiple className="sr-only" onChange={e => { chooseFiles(e.target.files); e.currentTarget.value = ""; }} />
              </label>
              {files.length > 0 && <div className="mt-3 space-y-2">{files.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center justify-between rounded-lg bg-black/20 px-3 py-2 text-xs"><span className="truncate pr-3">{file.name}</span><button type="button" onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))} aria-label="Retirer la photo"><X size={16} /></button></div>)}</div>}
            </div>
          </section>

          <section className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 sm:p-5">
            <h2 className="font-bold text-amber-200">3. Engagement et conformité</h2>
            <p className="mt-2 text-sm leading-6 text-gray-300">Moshi interdit notamment les produits illégaux, contrefaits, volés, dangereux ou soumis à restriction sans autorisation. L'envoi de cette candidature ne garantit pas son approbation. L'administration peut demander des justificatifs, refuser des produits ou suspendre une boutique en cas d'infraction.</p>
            <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-gray-200">
              <input type="checkbox" checked={legalConfirmed} onChange={e => setLegalConfirmed(e.target.checked)} className="mt-1 h-4 w-4 accent-purple-500" />
              <span>Je confirme que les informations fournies sont exactes et que les produits proposés respectent les lois applicables ainsi que les règles de vente de Moshi. *</span>
            </label>
          </section>

          <button type="submit" disabled={submitting || !legalConfirmed} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 via-purple-500 to-blue-500 px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {submitting ? <><Loader2 size={18} className="animate-spin" /> Envoi de la candidature…</> : "Envoyer ma candidature"}
          </button>
          <p className="pb-8 text-center text-[11px] leading-5 text-gray-500">Tu ne pourras pas publier de produits tant que ta candidature n'aura pas été approuvée par l'administration.</p>
        </form>
      </div>
    </main>
  );
}

const inputClass = "w-full rounded-xl border border-white/10 bg-[#080b12] px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-purple-400";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div><label className="mb-2 block text-sm font-medium text-gray-200">{label}</label>{children}</div>;
}
