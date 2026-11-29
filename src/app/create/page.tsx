"use client";

import { Suspense } from "react";
import CreatePageContent from "./CreatePageContent";

// Ce composant "enveloppe" permet de satisfaire la règle de Suspense de Next.js
export default function CreatePage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#F8F7FB]">
        <div className="w-8 h-8 rounded-full border-4 border-purple-600 border-t-transparent animate-spin" />
      </div>
    }>
      <CreatePageContent />
    </Suspense>
  );
}