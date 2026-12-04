"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { X, Upload, Radio, ShoppingBag, Loader2, CalendarClock, Swords } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface CreateMenuProps {
  isOpen: boolean;
  onClose: () => void;
}

type UserRole = "acheteur" | "vendeur" | "admin";

export default function CreateMenu({ isOpen, onClose }: CreateMenuProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const loadRole = async () => {
      setLoading(true);
      setError("");
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) {
          if (!cancelled) {
            setRole(null);
            setError("Connecte-toi pour utiliser cette fonctionnalité.");
          }
          return;
        }
        const { data: profile, error: profileError } = await supabase
          .from("profiles").select("role").eq("id", user.id).maybeSingle();
        if (profileError) throw profileError;
        const metadataRole = user.app_metadata?.role;
        const rawRole = profile?.role || metadataRole || "acheteur";
        let normalizedRole: UserRole = "acheteur";
        if (rawRole === "admin" || metadataRole === "admin") normalizedRole = "admin";
        else if (["vendeur", "seller", "vendor", "merchant", "pro"].includes(rawRole)) normalizedRole = "vendeur";
        if (!cancelled) setRole(normalizedRole);
      } catch (err) {
        console.error("Erreur récupération rôle utilisateur :", err);
        if (!cancelled) {
          setRole(null);
          setError("Impossible de charger les autorisations du compte.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadRole();
    return () => { cancelled = true; };
  }, [isOpen, supabase]);

  const handleAction = (path: string) => {
    onClose();
    router.push(path);
  };
  const handleLive = (mode: "simple" | "vendeur") => {
    handleAction(mode === "vendeur" ? "/live/start?mode=vendeur" : "/live/start?mode=simple");
  };

  const tileClass = "group flex min-h-[116px] flex-col items-center justify-center gap-2 rounded-[22px] border border-white/75 bg-white/55 p-4 text-center shadow-[0_5px_18px_rgba(30,27,75,0.07)] backdrop-blur-xl transition active:scale-[0.97]";
  const iconClass = "flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F45AA5] via-[#8B5CF6] to-[#4FA3F7] text-white shadow-[0_5px_14px_rgba(108,99,240,0.22)]";

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.button
            type="button"
            aria-label="Fermer le menu Ajouter"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[260] bg-[#1E1B4B]/35 backdrop-blur-sm"
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="moshi-add-menu-title"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 26, stiffness: 230 }}
            className="fixed bottom-0 left-0 right-0 z-[270] max-h-[88dvh] overflow-y-auto rounded-t-[30px] border border-white/80 bg-[rgba(237,230,247,0.96)] px-5 pb-[calc(18px+env(safe-area-inset-bottom))] pt-5 text-[#1E1B4B] shadow-[0_-12px_38px_rgba(30,27,75,0.18)] backdrop-blur-2xl"
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#1E1B4B]/20" />
            <header className="mb-5 flex items-center justify-between">
              <div>
                <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-violet-600">MOSHI</p>
                <h2 id="moshi-add-menu-title" className="text-xl font-extrabold">Ajouter</h2>
                <p className="mt-1 text-xs text-[#1E1B4B]/65">Partage, vends et retrouve ta communauté</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/80 bg-white/65 text-[#1E1B4B] shadow-sm">
                <X size={18} />
              </button>
            </header>

            {loading ? (
              <div className="flex justify-center py-10"><Loader2 className="h-7 w-7 animate-spin text-violet-600" /></div>
            ) : error ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-center">
                <p className="text-xs font-medium text-rose-700">{error}</p>
                <button type="button" onClick={() => { setRole(null); setError(""); setLoading(true); router.refresh(); }} className="mt-3 rounded-full bg-white px-4 py-2 text-xs font-bold text-violet-700 shadow-sm">Actualiser</button>
              </div>
            ) : role ? (
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => handleAction("/create")} className={tileClass}>
                  <span className={iconClass}><Upload size={20} /></span>
                  <span>
                    <span className="block text-xs font-extrabold">Publier une vidéo</span>
                    <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Choisir dans la galerie</span>
                  </span>
                </button>

                <button type="button" onClick={() => handleAction("/seller")} className={tileClass}>
                  <span className={iconClass}><ShoppingBag size={20} /></span>
                  <span>
                    <span className="block text-xs font-extrabold">Ajouter un produit</span>
                    <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">{role === "vendeur" ? "Publier dans ma boutique" : "Ouvrir mon espace vendeur"}</span>
                  </span>
                </button>

                {role === "admin" ? (
                  <>
                    <button type="button" onClick={() => handleLive("simple")} className={tileClass + " col-span-2 min-h-[76px] flex-row justify-start px-4 text-left"}>
                      <span className={iconClass}><Radio size={20} /></span>
                      <span className="flex-1">
                        <span className="block text-xs font-extrabold">Lancer un live simple</span>
                        <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Diffuser sans produits de boutique</span>
                      </span>
                    </button>
                    <button type="button" onClick={() => handleLive("vendeur")} className={tileClass + " col-span-2 min-h-[76px] flex-row justify-start px-4 text-left"}>
                      <span className={iconClass}><ShoppingBag size={20} /></span>
                      <span className="flex-1">
                        <span className="block text-xs font-extrabold">Lancer un live vendeur</span>
                        <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Présenter les produits d’une boutique</span>
                      </span>
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => handleLive(role === "vendeur" ? "vendeur" : "simple")} className={tileClass + " col-span-2 min-h-[76px] flex-row justify-start px-4 text-left"}>
                    <span className={iconClass}><Radio size={20} /></span>
                    <span className="flex-1">
                      <span className="block text-xs font-extrabold">{role === "vendeur" ? "Lancer un live vendeur" : "Lancer un live"}</span>
                      <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Diffuser en direct avec ta communauté</span>
                    </span>
                  </button>
                )}

                <button type="button" onClick={() => handleAction("/live/schedule")} className={tileClass}>
                  <span className={iconClass}><CalendarClock size={20} /></span>
                  <span>
                    <span className="block text-xs font-extrabold">Planifier un live</span>
                    <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Choisir une date</span>
                  </span>
                </button>

                <button type="button" onClick={() => handleAction("/live/match/new")} className={tileClass}>
                  <span className={iconClass}><Swords size={20} /></span>
                  <span>
                    <span className="block text-xs font-extrabold">Match</span>
                    <span className="mt-1 block text-[10px] text-[#1E1B4B]/60">Défier un créateur</span>
                  </span>
                </button>
              </div>
            ) : null}

            <div className="mt-5 flex justify-center border-t border-white/70 pt-4">
              <button type="button" onClick={onClose} className="rounded-full px-5 py-2 text-xs font-semibold text-[#1E1B4B]/65">Fermer</button>
            </div>
          </motion.section>
        </>
      )}
    </AnimatePresence>
  );
}
