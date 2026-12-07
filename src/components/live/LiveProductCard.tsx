"use client";

import Image from "next/image";
import { ShoppingBag } from "lucide-react";

export type PinnedProduct = {
  id: string;
  title?: string | null;
  price?: number | string | null;
  image_url?: string | null;
};

type Props = {
  product: PinnedProduct;
  onBuy: () => void;
};

/** Carte produit épinglé, façon TikTok Live Shopping, aux couleurs Moshi. */
export default function LiveProductCard({ product, onBuy }: Props) {
  return (
    <div
      data-no-heart
      className="pointer-events-auto absolute bottom-[calc(76px+34dvh+10px)] left-3 z-40 w-[min(76%,340px)]"
    >
      <button
        type="button"
        onClick={onBuy}
        className="flex w-full items-center gap-2.5 rounded-2xl bg-black/55 p-2 text-left backdrop-blur-xl active:scale-[0.99] transition"
      >
        <span className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
          {product.image_url ? (
            <Image src={product.image_url} alt={product.title || "Produit"} fill className="object-cover" unoptimized />
          ) : (
            <ShoppingBag className="absolute inset-0 m-auto text-white/50" size={22} />
          )}
          <span className="absolute left-0 top-0 rounded-br-lg bg-gradient-to-r from-moshi-pink to-moshi-purple px-1.5 text-[9px] font-black text-white">
            1
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12px] font-bold text-white">{product.title}</span>
          <span className="mt-0.5 block text-[13px] font-extrabold text-moshi-pink">
            {Number(product.price || 0).toLocaleString("fr-FR")} FCFA
          </span>
        </span>

        <span className="shrink-0 rounded-full bg-gradient-to-r from-moshi-pink via-moshi-purple to-moshi-purple px-3.5 py-2 text-[12px] font-extrabold text-white">
          Acheter
        </span>
      </button>
    </div>
  );
}
