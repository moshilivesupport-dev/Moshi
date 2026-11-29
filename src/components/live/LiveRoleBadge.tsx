
import { Crown, ShieldCheck, UserRound } from "lucide-react";

type Props = {
  role: "host" | "moderator" | "participant";
  compact?: boolean;
};

export default function LiveRoleBadge({
  role,
  compact = false,
}: Props) {
  const config = {
    host: {
      label: "HÔTE",
      icon: Crown,
      style:
        "border-yellow-400/30 bg-yellow-400/10 text-yellow-300",
    },
    moderator: {
      label: "MODÉRATEUR",
      icon: ShieldCheck,
      style:
        "border-violet-400/40 bg-violet-500/15 text-violet-200",
    },
    participant: {
      label: "PARTICIPANT",
      icon: UserRound,
      style:
        "border-white/15 bg-white/10 text-white/75",
    },
  }[role];

  const Icon = config.icon;

  return (
    <span
      role="status"
      aria-label={config.label}
      title={config.label}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-extrabold ${config.style}`}
    >
      <Icon size={12} />
      {!compact && config.label}
    </span>
  );
}
