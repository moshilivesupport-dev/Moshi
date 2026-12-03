"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export default function NetworkStatusBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (online) return null;
  return <div role="status" className="fixed left-0 right-0 top-0 z-[500] flex items-center justify-center gap-2 bg-gray-900 px-4 pb-2 pt-[max(env(safe-area-inset-top),10px)] text-center text-xs font-semibold text-white shadow-lg">
    <WifiOff className="h-4 w-4 shrink-0" /> En attente de connexion… Les réglages locaux sont conservés jusqu’au retour du réseau.
  </div>;
}
