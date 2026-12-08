"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Radio, Loader2 } from "lucide-react";

import { createClient } from "@/lib/supabase/client";
import { useMoshiPreferences } from "@/components/providers/MoshiPreferencesProvider";
import LivePreLiveSetup, { type SetupProduct } from "@/components/live/LivePreLiveSetup";
import { applyLiveSetup, type LiveSetupConfig } from "@/lib/live/liveSettings";

type ProductImage = {
  key?: string;
  url?: string;
} | string;

type SellerProduct = {
  id: string;
  title: string;
  price: number;
  currency: string;
  stock: number;
  images: ProductImage[] | null;
  store_name?: string | null;
};

function getProductImage(images: ProductImage[] | null): string | null {
  if (!Array.isArray(images)) return null;

  for (const image of images) {
    if (typeof image === "string" && image.trim()) {
      return image;
    }

    if (
      image &&
      typeof image === "object" &&
      typeof image.url === "string" &&
      image.url.trim()
    ) {
      return image.url;
    }
  }

  return null;
}

function StartLiveForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);
  const { formatMoney } = useMoshiPreferences();

  const requestedMode = searchParams.get("mode");
  const mode = requestedMode === "vendeur" ? "vendeur" : "simple";

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [sellerApproved, setSellerApproved] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [products, setProducts] = useState<SellerProduct[]>([]);
  const [pageError, setPageError] = useState("");

  useEffect(() => {
    let active = true;

    const init = async () => {
      setLoading(true);
      setPageError("");

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace("/auth/login");
          return;
        }

        if (!active) return;

        setUserId(user.id);

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role,seller_status")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        if (!profile) {
          throw new Error("Ton profil Moshi est introuvable.");
        }

        const currentRole = profile.role || "acheteur";
        const approved =
          currentRole === "admin" ||
          (profile.seller_status === "approved" &&
            (currentRole === "vendeur" || currentRole === "seller"));

        if (!active) return;

        setRole(currentRole);
        setSellerApproved(approved);

        if (mode === "vendeur" && !approved) {
          setPageError(
            "Le live vendeur est réservé aux vendeurs dont le compte est approuvé."
          );
          return;
        }

        if (approved) {
          let productRows: any[] = [];
          if (currentRole === "admin") {
            const { data: sessionData } = await supabase.auth.getSession();
            const token = sessionData.session?.access_token;
            if (!token) throw new Error("Session expirée. Reconnecte-toi.");
            const response = await fetch("/api/products?include_products=1", {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
            });
            const result = await response.json().catch(() => null);
            if (!response.ok) throw new Error(result?.error || "Impossible de charger les produits des boutiques.");
            productRows = result?.products || [];
          } else {
            const { data, error: productsError } = await supabase
              .from("products")
              .select("id,title,price,currency,stock,images")
              .eq("seller_id", user.id)
              .eq("status", "active")
              .gt("stock", 0)
              .order("created_at", { ascending: false });
            if (productsError) throw productsError;
            productRows = data || [];
          }

          if (!active) return;

          setProducts(
            productRows.map((product: any) => ({
              ...product,
              price: Number(product.price || 0),
              stock: Number(product.stock || 0),
              currency: product.currency || "XOF",
              images: Array.isArray(product.images) ? product.images : [],
            }))
          );
        }
      } catch (error: any) {
        console.error("Initialisation du live :", error);

        if (active) {
          setPageError(
            error?.message || "Impossible de préparer ton direct."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();

    return () => {
      active = false;
    };
  }, [mode, router, supabase]);

  const handleStart = async (config: LiveSetupConfig) => {
    if (!userId || starting) return;

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    if (cleanTitle.length < 3 || cleanTitle.length > 100) {
      setPageError("Le titre doit contenir entre 3 et 100 caractères.");
      return;
    }

    if (cleanDescription.length > 1000) {
      setPageError("La description ne doit pas dépasser 1 000 caractères.");
      return;
    }

    if (mode === "vendeur" && !sellerApproved) {
      setPageError("Ton compte vendeur n'est pas encore approuvé.");
      return;
    }

    if (selectedProduct && !products.some((p) => p.id === selectedProduct)) {
      setPageError("Le produit sélectionné n'est plus disponible.");
      return;
    }

    setStarting(true);
    setPageError("");

    try {
      const { data, error } = await supabase.rpc("create_live_session", {
        p_title: cleanTitle,
        p_description: cleanDescription || null,
        p_product_id: mode === "vendeur" ? selectedProduct : null,
        p_mode: mode,
      });

      if (error) throw error;

      if (!data || typeof data !== "string") {
        throw new Error("Supabase n'a pas retourné l'identifiant du direct.");
      }

      // Catégorie, audience, couverture, filtre, commentaires : enregistrés dans lives.settings.
      // Une erreur ici ne doit pas empêcher le direct de démarrer.
      const settingsError = await applyLiveSetup(supabase, data, userId, config);
      if (settingsError) console.error("Réglages du live non enregistrés :", settingsError);

      router.push(`/live/${data}`);
    } catch (error: any) {
      console.error("Création du direct :", error);

      setPageError(
        error?.message || "Impossible de lancer le direct. Réessaie."
      );
      setStarting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-black">
        <Loader2 className="w-10 h-10 text-moshi-pink animate-spin" />
      </div>
    );
  }

  if (pageError && mode === "vendeur" && !sellerApproved) {
    return (
      <main className="min-h-[100dvh] bg-moshi-bg p-5 flex items-center justify-center">
        <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-sm text-center">
          <div className="w-14 h-14 mx-auto rounded-full bg-moshi-pink/15 flex items-center justify-center">
            <Radio className="text-moshi-pink" size={26} />
          </div>
          <h1 className="text-lg font-extrabold mt-4">
            Live vendeur indisponible
          </h1>
          <p className="text-sm text-gray-500 mt-2">{pageError}</p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="mt-6 w-full rounded-xl bg-moshi-gradient text-white py-3 font-bold"
          >
            Retour à l'accueil
          </button>
        </div>
      </main>
    );
  }

  const setupProducts: SetupProduct[] = products.map((product) => ({
    id: product.id,
    title: product.title,
    priceLabel: formatMoney(product.price),
    stock: product.stock,
    imageUrl: getProductImage(product.images),
  }));

  return (
    <LivePreLiveSetup
      mode={mode}
      title={title}
      onTitleChange={setTitle}
      description={description}
      onDescriptionChange={setDescription}
      products={setupProducts}
      selectedProduct={selectedProduct}
      onSelectProduct={setSelectedProduct}
      error={pageError}
      starting={starting}
      onStart={handleStart}
      onCancel={() => router.back()}
    />
  );
}

export default function StartLivePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] flex items-center justify-center bg-black">
          <Loader2 className="w-10 h-10 text-moshi-pink animate-spin" />
        </div>
      }
    >
      <StartLiveForm />
    </Suspense>
  );
}

