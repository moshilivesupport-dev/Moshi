"use client";

import Image from "next/image";
import { ShoppingBag } from "lucide-react";

export type PinnedProduct = {
  id: string;
  title?: string | null;
  price?: number | string | null;
  image_url?: string | null;
  stock?: number | null;
};

type Props = {
  product: PinnedProduct;
  onBuy: () => void;
  /** Hôte : le bouton devient « Changer » et la carte porte l'étiquette EN VITRINE. */
  isHost?: boolean;
};

/** Carte produit en vitrine, en bas de l'écran : l'achat est toujours à portée du pouce. */
export default function LiveProductCard({ product, onBuy, isHost = false }: Props) {
  const stock = typeof product.stock === "number" ? product.stock : null;
  const lowStock = stock !== null && stock > 0 && stock <= 10;

  return (
    <div
      data-no-heart
      className="pointer-events-auto absolute inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),10px)+54px)] z-40"
    >
      <div className="flex items-center gap-3 rounded-[22px] bg-[#14111C]/90 p-2.5 backdrop-blur-xl">
        <span className="relative block h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
          {product.image_url ? (
            <Image src={product.image_url} alt={product.title || "Produit"} fill className="object-cover" unoptimized />
          ) : (
            <ShoppingBag className="absolute inset-0 m-auto text-white/50" size={20} />
          )}
        </span>

        <span className="min-w-0 flex-1 leading-tight">
          {isHost && <span className="block text-[10px] font-extrabold uppercase tracking-wider text-moshi-pink">En vitrine</span>}
          <span className="block truncate text-[14px] font-bold text-white">{product.title}</span>
          <span className="mt-0.5 block text-[13px] font-extrabold text-moshi-pink">
            {Number(product.price || 0).toLocaleString("fr-FR")} FCFA
            {lowStock && <span className="ml-1.5 text-[11px] font-semibold text-white/70">· {stock} restant{stock > 1 ? "s" : ""}</span>}
          </span>
        </span>

        <button
          type="button"
          onClick={onBuy}
          className="h-10 shrink-0 rounded-full bg-moshi-gradient px-4 text-[13px] font-extrabold text-[#1A1030] active:scale-95 transition"
        >
          {isHost ? "Changer" : "Acheter"}
        </button>
      </div>
    </div>
  );
}
