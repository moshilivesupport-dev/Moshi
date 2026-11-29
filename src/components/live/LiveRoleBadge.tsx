
import { Crown, ShieldCheck } from "lucide-react";

type Props = {
  role: "host" | "moderator" | "participant";
  compact?: boolean;
};

export default function LiveRoleBadge({
  role,
  compact = false,
}: Props) {
  if (role === "host") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-yellow-400/30 bg-yellow-400/10 px-2 py-1 text-[10px] font-extrabold text-yellow-300">
        <Crown size={12} />
        {!compact && "HÔTE"}
      </span>
    );
  }

  if (role === "moderator") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-1 text-[10px] font-extrabold text-violet-200">
        <ShieldCheck size={12} />
        {!compact && "MODÉRATEUR"}
      </span>
    );
  }

  return null;
}
