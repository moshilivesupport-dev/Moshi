"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Video,
  Upload,
  Radio,
  ShoppingBag,
  Loader2,
  ShieldCheck,
  CalendarClock,
  Swords,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface CreateMenuProps {
  isOpen: boolean;
  onClose: () => void;
}

type UserRole = "acheteur" | "vendeur" | "admin";

export default function CreateMenu({
  isOpen,
  onClose,
}: CreateMenuProps) {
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
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          if (!cancelled) {
            setRole(null);
            setError("Connecte-toi pour utiliser cette fonctionnalité.");
          }
          return;
        }

        const { data: profile, error: profileError } =
          await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .maybeSingle();

        if (profileError) throw profileError;

        const metadataRole = user.app_metadata?.role;
        const rawRole = profile?.role || metadataRole || "acheteur";

        let normalizedRole: UserRole = "acheteur";

        if (rawRole === "admin" || metadataRole === "admin") {
          normalizedRole = "admin";
        } else if (
          rawRole === "vendeur" ||
          rawRole === "seller" ||
          rawRole === "vendor" ||
          rawRole === "merchant" ||
          rawRole === "pro"
        ) {
          normalizedRole = "vendeur";
        }

        if (!cancelled) {
          setRole(normalizedRole);
        }
      } catch (err) {
        console.error("Erreur récupération rôle utilisateur :", err);
        if (!cancelled) {
          setRole(null);
          setError("Impossible de charger les autorisations du compte.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadRole();

    return () => {
      cancelled = true;
    };
  }, [isOpen, supabase]);

  const handleAction = (path: string) => {
    onClose();
    router.push(path);
  };

  const handleLive = () => {
    if (role === "vendeur") {
      handleAction("/live/start");
      return;
    }

    if (role === "acheteur" || role === "admin") {
      handleAction("/live/start?mode=simple");
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
          />

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="fixed bottom-0 left-0 right-0 z-[70] bg-white rounded-t-[32px] p-5 pb-safe max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-extrabold text-moshi-text">
                  Créer
                </h2>

                {role === "admin" && (
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-purple-600">
                    <ShieldCheck size={12} />
                    Administrateur Moshi
                  </div>
                )}

                {role === "acheteur" && (
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    Partage ton contenu avec la communauté
                  </p>
                )}

                {role === "vendeur" && (
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    Publie et développe ta boutique
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600"
              >
                <X size={16} />
              </button>
            </div>

            {loading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="w-6 h-6 text-moshi-purple animate-spin" />
              </div>
            ) : error ? (
              <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-center">
                <p className="text-xs text-red-600">{error}</p>
                <button
                  type="button"
                  onClick={() => {
                    setRole(null);
                    setError("");
                    setLoading(true);
                    router.refresh();
                  }}
                  className="mt-2 text-xs font-bold text-moshi-purple"
                >
                  Actualiser
                </button>
              </div>
            ) : role ? (
              <div className="flex flex-col gap-2">
                
                {/* LIGNE 1 : Vidéos */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAction("/create/record")} 
                    className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-gray-50 active:scale-95 transition"
                  >
                    <div className="w-10 h-10 rounded-xl moshi-gradient flex items-center justify-center text-white shadow-sm">
                      <Video size={18} />
                    </div>
                    <div className="text-center">
                      <p className="font-bold text-moshi-text text-xs">
                        Enregistrer
                      </p>
                      <p className="text-[10px] text-gray-500 mt-0.5">
                        Caméra
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAction("/create")}
                    className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-gray-50 active:scale-95 transition"
                  >
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-400 to-cyan-400 flex items-center justify-center text-white shadow-sm">
                      <Upload size={18} />
                    </div>
                    <div className="text-center">
                      <p className="font-bold text-moshi-text text-xs">
                        Publier une vidéo
                      </p>
                      <p className="text-[10px] text-gray-500 mt-0.5">
                        Choisir une vidéo
                      </p>
                    </div>
                  </button>
                </div>

                {/* LIGNE 2 : Actions Vendeur / Admin */}
                {role === "vendeur" && (
                  <div className="grid grid-cols-2 gap-2">
                    {role === "vendeur" && (
                      <button
                        type="button"
                        onClick={() => handleAction("/live/start")}
                        className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-gray-50 active:scale-95 transition"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-pink-500 flex items-center justify-center text-white shadow-sm">
                          <Radio size={18} />
                        </div>
                        <div className="text-center">
                          <p className="font-bold text-moshi-text text-xs">
                            Live
                          </p>
                          <p className="text-[10px] text-gray-500 mt-0.5">
                            Vendre en direct
                          </p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleAction("/seller")}
                      className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-gray-50 active:scale-95 transition"
                    >
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-400 flex items-center justify-center text-white shadow-sm">
                        <ShoppingBag size={18} />
                      </div>
                      <div className="text-center">
                        <p className="font-bold text-moshi-text text-xs">
                          Ajouter un article
                        </p>
                        <p className="text-[10px] text-gray-500 mt-0.5">
                          Publier dans ma boutique
                        </p>
                      </div>
                    </button>
                  </div>
                )}

                {role !== "vendeur" && role !== "admin" && (
                  <button
                    type="button"
                    onClick={() => handleAction("/seller")}
                    className="flex items-center gap-3 rounded-2xl border border-purple-100 bg-purple-50 p-3 text-left active:scale-[0.98] transition"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white">
                      <ShoppingBag size={18} />
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-bold text-moshi-text">Ouvrir ma boutique</p>
                      <p className="mt-0.5 text-[10px] text-gray-500">Créer mon espace vendeur</p>
                    </div>
                  </button>
                )}

                {/* LIGNE 3 : Live classique */}
                {role !== "vendeur" && (
                  <button
                    type="button"
                    onClick={handleLive}
                    className="flex items-center justify-center gap-3 p-3 rounded-2xl bg-gray-50 active:scale-95 transition border border-gray-100"
                  >
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-500 to-pink-500 flex items-center justify-center text-white shadow-sm">
                      <Radio size={16} />
                    </div>
                    <div className="text-left flex-1">
                      <p className="font-bold text-moshi-text text-xs">
                        {role === "admin" ? "Passer en live" : "Lancer un Live"}
                      </p>
                    </div>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => handleAction("/live/schedule")} className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-purple-100 bg-purple-50 p-4 text-center active:scale-95 transition">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-pink-500 text-white"><CalendarClock size={18} /></div>
                    <div><p className="text-xs font-bold text-moshi-text">Planifier un live</p><p className="mt-0.5 text-[10px] font-semibold text-gray-500">Choisir une date</p></div>
                  </button>
                  <button type="button" onClick={() => handleAction("/live/match/new")} className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-sky-100 bg-sky-50 p-4 text-center active:scale-95 transition">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-violet-500 text-white"><Swords size={18} /></div>
                    <div><p className="text-xs font-bold text-moshi-text">Match</p><p className="mt-0.5 text-[10px] font-semibold text-gray-500">Défier un créateur</p></div>
                  </button>
                </div>

                {/* LIGNE 4 : Administration */}
                {role === "admin" && (
                  <button
                    type="button"
                    onClick={() => handleAction("/admin")}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-purple-100 bg-purple-50 p-3 text-xs font-bold text-purple-700 active:scale-95 transition mt-1"
                  >
                    <ShieldCheck size={16} />
                    Administration Moshi
                  </button>
                )}
              </div>
            ) : null}

            <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={onClose}
                className="text-gray-500 font-medium"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleAction("/create")}
                className="text-moshi-purple font-bold flex items-center gap-1"
              >
                Tout voir →
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}