"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Loader2, Package, ShoppingBag, X } from "lucide-react";

import { createClient } from "@/lib/supabase/client";

type ShopProduct = {
  id: string;
  title: string;
  price: number;
  currency: string | null;
  stock: number;
  images: unknown;
};

type Props = {
  open: boolean;
  onClose: () => void;
  hostId: string;
  pinnedProductId: string | null;
  onBuy: (productId: string) => void;
};

function firstImage(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  for (const item of images) {
    if (typeof item === "string" && item.trim()) return item;
    if (item && typeof item === "object" && typeof (item as { url?: string }).url === "string") {
      const url = (item as { url: string }).url;
      if (url.trim()) return url;
    }
  }
  return null;
}

/** Liste des produits de la boutique du vendeur pendant le live (côté spectateur). */
export default function LiveShopSheet({ open, onClose, hostId, pinnedProductId, onBuy }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !hostId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    void supabase
      .from("products")
      .select("id,title,price,currency,stock,images")
      .eq("seller_id", hostId)
      .eq("status", "active")
      .gt("stock", 0)
      .order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (cancelled) return;
        if (queryError) {
          console.error("Produits du live :", queryError);
          setError("Impossible de charger la boutique.");
        } else {
          const rows = (data || []).map((row) => ({ ...row, price: Number(row.price || 0), stock: Number(row.stock || 0) })) as ShopProduct[];
          rows.sort((a, b) => Number(b.id === pinnedProductId) - Number(a.id === pinnedProductId));
          setProducts(rows);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, hostId, pinnedProductId, supabase]);

  if (!open) return null;

  return (
    <div
      data-no-heart
      className="absolute inset-0 z-[85] flex items-end bg-black/55"
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Boutique du live"
        className="max-h-[65dvh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-[#111111] p-3 pb-[max(env(safe-area-inset-bottom),12px)] text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <ShoppingBag size={18} className="text-moshi-pink" />
            Boutique {products.length > 0 && <span className="text-white/50">{products.length}</span>}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10">
            <X size={17} />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="animate-spin text-moshi-pink" size={24} />
          </div>
        ) : error ? (
          <p className="rounded-xl bg-red-500/10 p-3 text-xs text-red-300">{error}</p>
        ) : products.length === 0 ? (
          <div className="py-10 text-center">
            <Package size={30} className="mx-auto text-white/30" />
            <p className="mt-2 text-sm font-semibold text-white/80">Aucun produit disponible</p>
          </div>
        ) : (
          <div className="space-y-2">
            {products.map((product, index) => {
              const image = firstImage(product.images);
              const pinned = product.id === pinnedProductId;
              return (
                <div key={product.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-2.5">
                  <span className="relative block h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
                    {image ? <Image src={image} alt={product.title} fill className="object-cover" unoptimized /> : <Package className="absolute inset-0 m-auto text-white/40" size={22} />}
                    <span className="absolute left-0 top-0 rounded-br-lg bg-gradient-to-r from-moshi-pink to-moshi-purple px-1.5 text-[10px] font-black">{index + 1}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{product.title}</p>
                    <p className="text-sm font-extrabold text-moshi-pink">{product.price.toLocaleString("fr-FR")} FCFA</p>
                    <p className="text-[11px] text-white/50">
                      Stock : {product.stock}
                      {pinned && <span className="ml-2 rounded-full bg-pink-500/25 px-2 py-0.5 text-[10px] font-bold text-white">En présentation</span>}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onBuy(product.id)}
                    className="shrink-0 rounded-full bg-gradient-to-r from-moshi-pink via-moshi-purple to-moshi-purple px-4 py-2 text-xs font-extrabold"
                  >
                    Acheter
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
