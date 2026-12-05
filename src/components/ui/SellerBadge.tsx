"use client";

import { Store } from "lucide-react";

type SellerBadgeProps = { size?: "sm" | "md"; className?: string };

/** Petit badge boutique réservé aux comptes dont seller_status vaut approved. */
export default function SellerBadge({ size = "sm", className = "" }: SellerBadgeProps) {
  const dimensions = size === "md" ? "h-6 w-6 rounded-[8px]" : "h-[18px] w-[18px] rounded-[6px]";
  const iconSize = size === "md" ? 15 : 12;

  return (
    <span role="img" aria-label="Vendeur approuvé" title="Vendeur approuvé" className={`inline-flex shrink-0 items-center justify-center ${dimensions} bg-[#F3E8FF] text-[#7E22CE] ring-1 ring-[#E9D5FF] ${className}`}>
      <Store size={iconSize} strokeWidth={2.2} aria-hidden="true" />
    </span>
  );
}
