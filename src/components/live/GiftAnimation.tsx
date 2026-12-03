"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";

interface GiftAnimationProps {
  gift: {
    id?: string;
    icon: string;
    name: string;
    senderName: string;
    quantity?: number;
  } | null;
  onComplete: () => void;
}

export default function GiftAnimation({
  gift,
  onComplete,
}: GiftAnimationProps) {
  useEffect(() => {
    if (!gift) return;

    const timer = window.setTimeout(onComplete, 5200);
    return () => window.clearTimeout(timer);
  }, [gift, onComplete]);

  return (
    <AnimatePresence>
      {gift && (
        <motion.div
          key={gift.id || `${gift.name}-${gift.senderName}`}
          initial={{ opacity: 0, x: -24, y: 12, scale: 0.94 }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: 0, x: -18, y: -8, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 180, damping: 18 }}
          className="pointer-events-none fixed bottom-[calc(76px+30dvh)] left-3 z-[90] flex max-w-[min(78vw,300px)] items-center gap-3 rounded-2xl border border-white/15 bg-black/55 px-3 py-2.5 text-white backdrop-blur-xl"
        >
          <motion.div
            animate={{ rotate: [0, -8, 8, 0], scale: [1, 1.12, 1] }}
            transition={{ duration: 1.1, repeat: 2 }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-pink-500 text-2xl"
          >
            {gift.icon}
          </motion.div>
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-pink-200">Cadeau Moshi</p>
            <p className="truncate text-xs font-extrabold">{gift.senderName} a envoyé {gift.name}</p>
            {(gift.quantity ?? 1) > 1 && <p className="text-[10px] font-bold text-amber-200">× {gift.quantity}</p>}
          </div>
          <span className="shrink-0 text-sm">✨</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}