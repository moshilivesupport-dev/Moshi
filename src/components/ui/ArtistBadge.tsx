import { Sparkles } from "lucide-react";

export default function ArtistBadge({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border border-pink-300/30 bg-gradient-to-r from-pink-500/15 via-violet-500/15 to-sky-500/15 font-bold text-pink-600 ${size === "sm" ? "px-2 py-0.5 text-[9px]" : "px-2.5 py-1 text-[10px]"}`}>
      <Sparkles size={size === "sm" ? 10 : 12} />
      ARTISTE
    </span>
  );
}
