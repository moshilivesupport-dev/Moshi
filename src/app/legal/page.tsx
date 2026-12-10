"use client";

import Link from "next/link";
import { ArrowLeft, FileText, ShieldCheck, Headphones, ChevronRight, Info } from "lucide-react";

export default function LegalInformationPage() {
  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-[calc(120px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-purple-100 bg-white/95 px-4 py-3 backdrop-blur">
        <Link href="/settings" aria-label="Retour aux paramètres" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50">
          <ArrowLeft className="h-5 w-5 text-gray-800" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold text-gray-900">Informations légales</h1>
          <p className="text-[11px] text-gray-500">Transparence et documents Moshi</p>
        </div>
        <ShieldCheck className="h-6 w-6 text-moshi-purple" />
      </header>
      <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
        <section className="rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 via-purple-50 to-blue-50 text-moshi-purple"><Info className="h-5 w-5" /></div>
          <h2 className="text-sm font-bold text-gray-900">Documents officiels</h2>
          <p className="mt-2 text-sm leading-6 text-gray-600">Les conditions générales d’utilisation et la politique de confidentialité doivent être publiées ici dans leur version validée par l’équipe Moshi. Cette page ne remplace pas ces documents et ne prétend pas constituer un avis juridique.</p>
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">Les textes contractuels complets restent à finaliser avant de les présenter comme documents officiels aux utilisateurs.</p>
        </section>
        <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm divide-y divide-gray-100">
          <Link href="/legal/virtual-items" className="flex items-center gap-3 p-4">
            <span className="rounded-xl bg-purple-50 p-3 text-moshi-purple"><FileText className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-gray-900">Articles virtuels et cadeaux</span><span className="mt-0.5 block text-xs text-gray-500">Informations disponibles sur les biens numériques</span></span>
            <ChevronRight className="h-5 w-5 text-moshi-purple" />
          </Link>
          <Link href="/support/report-problem" className="flex items-center gap-3 p-4">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Headphones className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-gray-900">Contacter Moshi</span><span className="mt-0.5 block text-xs text-gray-500">Question sur tes données, ton compte ou un achat</span></span>
            <ChevronRight className="h-5 w-5 text-moshi-purple" />
          </Link>
        </section>
      </div>
    </main>
  );
}
