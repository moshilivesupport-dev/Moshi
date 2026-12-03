"use client";

import type { ReactNode } from "react";
import Image from "next/image";

type MoshiAppHeaderProps = {
  actions: ReactNode;
  children?: ReactNode;
};

export default function MoshiAppHeader({ actions, children }: MoshiAppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-gray-100 bg-white/95 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)] shadow-sm backdrop-blur-xl">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <Image
          src="/brand/moshi-logo.jpg"
          alt="Moshi"
          width={116}
          height={40}
          priority
          className="h-9 w-auto shrink-0 object-contain"
        />
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </div>
      {children}
    </header>
  );
}
