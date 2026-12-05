import type { CSSProperties } from "react";

type VerifiedBadgeProps = {
  size?: number;
  className?: string;
};

export default function VerifiedBadge({ size = 18, className = "" }: VerifiedBadgeProps) {
  const style: CSSProperties = { width: size, height: size };
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label="Compte certifié"
      title="Compte certifié"
      className={`inline-block shrink-0 align-[-0.16em] drop-shadow-sm ${className}`}
      style={style}
    >
      <path
        d="M12 1.25 14.35 2.6l2.7-.15 1.15 2.45 2.45 1.15-.15 2.7L21.85 11l-1.35 2.35.15 2.7-2.45 1.15-1.15 2.45-2.7-.15L12 20.85l-2.35-1.35-2.7.15-1.15-2.45-2.45-1.15.15-2.7L2.15 11 3.5 8.65l-.15-2.7L5.8 4.8l1.15-2.45 2.7.15L12 1.25Z"
        fill="#2589F5"
      />
      <path
        d="m7.8 11.9 2.7 2.65 5.75-5.8"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
