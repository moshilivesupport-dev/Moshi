"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  MessageCircle,
  Plus,
  ShoppingBag,
  User,
} from "lucide-react";
import { motion } from "framer-motion";

import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { useMoshiPreferences } from "@/components/providers/MoshiPreferencesProvider";
import CreateMenu from "@/components/layout/CreateMenu";

const links = [
  { href: "/", label: "Accueil", icon: Home },
  { href: "/shop", label: "Boutique", icon: ShoppingBag },
  { href: "/create", label: "Créer", icon: Plus, central: true },
  { href: "/messages", label: "Messagerie", icon: MessageCircle },
  { href: "/profile/me", label: "Profil", icon: User },
];

const hiddenRoutes = ["/admin", "/seller", "/auth", "/live", "/create", "/create/record", "/live/schedule", "/schedule-live"];

export default function BottomNav() {
  const pathname = usePathname();
  const { t } = useMoshiPreferences();
  const supabase = useMemo(() => createClient(), []);
  const [unreadMessageCount, setUnreadMessageCount] = useState<number | null>(null);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let messagesChannel: ReturnType<typeof supabase.channel> | null = null;

    const refreshCounts = async (userId: string) => {
      const messagesResult = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", userId)
        .eq("read", false);

      if (messagesResult.error) {
        console.error("Impossible de recalculer les messages non lus :", messagesResult.error);
        if (active) {
          setUnreadMessageCount(null);
        }
        return;
      }

      if (active) {
        setUnreadMessageCount(messagesResult.count ?? 0);
      }
    };

    const initialize = async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) {
        console.error("Authentification pour les badges impossible :", error);
        if (active) {
          setUnreadMessageCount(null);
        }
        return;
      }

      if (!user) {
        if (active) {
          setUnreadMessageCount(0);
        }
        return;
      }

      await refreshCounts(user.id);
      if (!active) return;

      messagesChannel = supabase
        .channel(`nav-unread-messages-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "messages",
            filter: `receiver_id=eq.${user.id}`,
          },
          () => void refreshCounts(user.id)
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.error("Temps réel des badges de messagerie indisponible.");
          }
        });

    };

    void initialize();

    return () => {
      active = false;
      if (messagesChannel) void supabase.removeChannel(messagesChannel);
    };
  }, [supabase]);

  const isProductDetail = /^\/shop\/[^/]+\/?$/.test(pathname);
  const isVideoPlayer = pathname === "/videos" || pathname.startsWith("/videos/");
  const shouldHideNavigation =
    isVideoPlayer ||
    isProductDetail ||
    hiddenRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  if (shouldHideNavigation) return null;

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-[250] pb-[env(safe-area-inset-bottom)]">
        <nav
          aria-label={t("Navigation principale")}
          className={cn(
            "mx-auto flex h-[76px] w-full items-center justify-around rounded-t-[24px] border border-white/70 px-2 backdrop-blur-2xl",
            "bg-[rgba(237,230,247,0.84)] shadow-[0_-8px_30px_rgba(30,27,75,0.12)]"
          )}
        >
          {links.map((link) => {
            const Icon = link.icon;
            const isActive =
              link.href === "/"
                ? pathname === "/"
                : link.href === "/profile/me"
                  ? pathname === "/profile" || pathname.startsWith("/profile/")
                  : pathname.startsWith(link.href);

            if (link.central) {
              return (
                <button
                  key={link.href}
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                      navigator.vibrate?.(8);
                    }
                    setIsCreateMenuOpen(true);
                  }}
                  aria-label="Ouvrir le menu Ajouter"
                  className="relative flex h-full w-[60px] shrink-0 items-center justify-center"
                >
                  <motion.span
                    whileTap={{ scale: 0.92 }}
                    className="relative flex h-[56px] w-[60px] items-center justify-center"
                  >
                    <span className="relative flex h-[38px] w-[56px] items-center justify-center rounded-[13px] bg-gradient-to-r from-[#6C63F0] to-[#4FA3F7] text-white shadow-[0_0_18px_rgba(108,99,240,0.32)]">
                      <Plus className="h-[23px] w-[23px]" strokeWidth={3.2} />
                    </span>
                  </motion.span>
                </button>
              );
            }

            const badgeCount = link.href === "/messages" ? unreadMessageCount : null;
            const badgeLabel =
              badgeCount !== null && badgeCount > 99 ? "99+" : badgeCount;

            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={(event) => {
                  // Sur iOS, forcer une navigation navigateur vers l'accueil
                  // évite de rester bloqué sur le profil avec une transition App Router.
                  if (link.href === "/") {
                    event.preventDefault();
                    window.location.assign("/");
                  }
                }}
                className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2"
              >
                <div className="relative flex h-9 w-10 items-center justify-center">
                  {isActive ? (
                    <svg viewBox="0 0 24 24" className="h-[25px] w-[25px]" aria-hidden="true">
                      <defs><linearGradient id="moshi-nav-active" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#F45AA5"/><stop offset="52%" stopColor="#8B5CF6"/><stop offset="100%" stopColor="#4FA3F7"/></linearGradient></defs>
                      <Icon width={24} height={24} stroke="url(#moshi-nav-active)" fill={link.href === "/" ? "url(#moshi-nav-active)" : "none"} strokeWidth={2.5}/>
                    </svg>
                  ) : (
                    <Icon className="h-[24px] w-[24px] text-[#1E1B4B]" strokeWidth={1.8}/>
                  )}
                  {badgeCount !== null && badgeCount > 0 && (
                    <span className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-[#FF2D55] px-1 text-[9px] font-bold leading-none text-white shadow-sm">
                      {badgeLabel}
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "whitespace-nowrap text-[11px] leading-none transition-colors text-[#1E1B4B]",
                    isActive ? "font-extrabold" : "font-medium"
                  )}
                >
                  {t(link.label)}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
      <CreateMenu isOpen={isCreateMenuOpen} onClose={() => setIsCreateMenuOpen(false)} />
    </>
  );
}
