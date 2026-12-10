"use client";

import { useState } from "react";
import { ArrowLeft, CloudUpload, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";

type MigrationResult = {
  success?: boolean;
  error?: string;
  total?: number;
  copied?: number;
  alreadyInR2?: number;
  referencesUpdated?: number;
  totalBytes?: number;
  sourceFilesPreserved?: boolean;
};

export default function MediaMigrationPanel() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [error, setError] = useState("");

  const runMigration = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/admin/media-migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => null) as MigrationResult | null;
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || "La migration n'a pas pu être terminée.");
      }
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Erreur pendant la migration.");
    } finally {
      setBusy(false);
    }
  };

  const formatBytes = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} Ko`
      : `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;

  return (
    <main className="min-h-[100dvh] bg-[#080b12] px-4 py-6 text-white sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href="/admin" className="mb-6 inline-flex items-center gap-2 text-sm text-white/65 hover:text-white">
          <ArrowLeft size={16} /> Administration
        </Link>

        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 sm:p-7">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500/20 via-purple-500/20 to-blue-500/20 text-pink-200">
            <CloudUpload size={24} />
          </div>
          <h1 className="mt-4 text-xl font-bold sm:text-2xl">Migration des couvertures LIVE vers R2</h1>
          <p className="mt-2 text-sm leading-6 text-white/65">
            Copie les couvertures encore présentes dans Supabase Storage vers le bucket Cloudflare R2 « moshi »,
            puis remplace leurs références dans les réglages des lives.
          </p>

          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] p-4 text-sm text-emerald-100/85">
            <ShieldCheck size={19} className="mt-0.5 shrink-0" />
            <p>Les fichiers Supabase originaux ne sont jamais supprimés. La migration peut être relancée sans recréer les fichiers déjà copiés dans R2.</p>
          </div>

          <button
            type="button"
            onClick={runMigration}
            disabled={busy}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {busy ? <Loader2 size={18} className="animate-spin" /> : <CloudUpload size={18} />}
            {busy ? "Migration en cours…" : "Migrer les couvertures vers R2"}
          </button>

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-200">{error}</p>
          )}

          {result && (
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
              <p className="font-semibold text-emerald-300">Migration terminée</p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div><p className="text-2xl font-bold tabular-nums">{result.total ?? 0}</p><p className="text-xs text-white/55">Fichiers trouvés</p></div>
                <div><p className="text-2xl font-bold tabular-nums">{result.copied ?? 0}</p><p className="text-xs text-white/55">Copiés vers R2</p></div>
                <div><p className="text-2xl font-bold tabular-nums">{result.alreadyInR2 ?? 0}</p><p className="text-xs text-white/55">Déjà dans R2</p></div>
                <div><p className="text-2xl font-bold tabular-nums">{result.referencesUpdated ?? 0}</p><p className="text-xs text-white/55">Références corrigées</p></div>
              </div>
              <p className="mt-4 text-xs text-white/55">
                Volume vérifié : {formatBytes(result.totalBytes ?? 0)}. Originaux Supabase conservés : {result.sourceFilesPreserved ? "oui" : "à vérifier"}.
              </p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
