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
  X,
} from "lucide-react";
import { motion } from "framer-motion";

import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import CreateMenu from "./CreateMenu";
import { useMoshiPreferences } from "@/components/providers/MoshiPreferencesProvider";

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
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [unreadMessageCount, setUnreadMessageCount] = useState<number | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let messagesChannel: ReturnType<typeof supabase.channel> | null = null;
    let notificationsChannel: ReturnType<typeof supabase.channel> | null = null;

    const refreshCounts = async (userId: string) => {
      const [messagesResult, notificationsResult] = await Promise.all([
        supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("receiver_id", userId)
          .eq("read", false),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("read_at", null),
      ]);

      if (messagesResult.error || notificationsResult.error) {
        console.error("Impossible de recalculer les badges Moshi :", {
          messages: messagesResult.error,
          notifications: notificationsResult.error,
        });
        if (active) {
          setUnreadMessageCount(null);
          setUnreadNotificationCount(null);
        }
        return;
      }

      if (active) {
        setUnreadMessageCount(messagesResult.count ?? 0);
        setUnreadNotificationCount(notificationsResult.count ?? 0);
      }
    };

    const initialize = async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) {
        console.error("Authentification pour les badges impossible :", error);
        if (active) {
          setUnreadMessageCount(null);
          setUnreadNotificationCount(null);
        }
        return;
      }

      if (!user) {
        if (active) {
          setUnreadMessageCount(0);
          setUnreadNotificationCount(0);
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

      notificationsChannel = supabase
        .channel(`nav-unread-notifications-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          () => void refreshCounts(user.id)
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.error("Temps réel des badges de notifications indisponible.");
          }
        });
    };

    void initialize();

    return () => {
      active = false;
      if (messagesChannel) void supabase.removeChannel(messagesChannel);
      if (notificationsChannel) void supabase.removeChannel(notificationsChannel);
    };
  }, [supabase]);

  const isProductDetail = /^\/shop\/[^/]+\/?$/.test(pathname);
  const shouldHideNavigation =
    isProductDetail ||
    hiddenRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  if (shouldHideNavigation) return null;

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-50 pb-[env(safe-area-inset-bottom)]">
        <nav
          aria-label={t("Navigation principale")}
          className={cn(
            "mx-auto flex h-[68px] w-full items-center justify-around border-t px-2 backdrop-blur-xl",
            pathname === "/"
              ? "border-white/10 bg-[#111018]/90 shadow-[0_-8px_28px_rgba(0,0,0,0.22)]"
              : "border-[var(--moshi-border)] bg-[var(--moshi-surface)] shadow-lg"
          )}
        >
          {links.map((link) => {
            const Icon = link.icon;
            const isActive =
              link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);

            if (link.central) {
              return (
                <button
                  key={link.href}
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                      navigator.vibrate?.(8);
                    }
                    setIsCreateMenuOpen((open) => !open);
                  }}
                  aria-label={isCreateMenuOpen ? t("Fermer le menu de création") : t(link.label)}
                  aria-expanded={isCreateMenuOpen}
                  className="relative flex h-full w-[54px] shrink-0 items-center justify-center"
                >
                  <motion.span
                    whileTap={{ scale: 0.9, rotate: isCreateMenuOpen ? -8 : 0 }}
                    className="relative flex h-[46px] w-[46px] items-center justify-center"
                  >
                    <span aria-hidden="true" className="absolute inset-0 rounded-[17px] moshi-gradient opacity-25 blur-[7px]" />
                    <span className="relative flex h-[44px] w-[44px] items-center justify-center rounded-[16px] border border-white/35 moshi-gradient text-white shadow-[0_5px_16px_rgba(157,123,234,0.32)] ring-1 ring-black/10">
                      {isCreateMenuOpen ? (
                        <X className="h-[21px] w-[21px]" strokeWidth={2.7} />
                      ) : (
                        <Plus className="h-[25px] w-[25px]" strokeWidth={2.8} />
                      )}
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
                className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2"
              >
                <div className="relative">
                  <Icon
                    className={cn(
                      "h-[24px] w-[24px] transition-colors",
                      isActive ? pathname === "/" ? "text-white" : "text-moshi-purple" : pathname === "/" ? "text-white/60" : "text-gray-600"
                    )}
                    strokeWidth={isActive ? 2.5 : 2}
                  />
                  {badgeCount !== null && badgeCount > 0 && (
                    <span className="absolute -right-2 -top-2 flex min-h-4 min-w-4 items-center justify-center rounded-full moshi-gradient px-1 text-[9px] font-bold leading-none text-white">
                      {badgeLabel}
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "whitespace-nowrap text-[11px] font-semibold leading-none transition-colors",
                    isActive ? (pathname === "/" ? "text-white" : "text-moshi-purple") : pathname === "/" ? "text-white/60" : "text-gray-600"
                  )}
                >
                  {t(link.label)}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <CreateMenu
        isOpen={isCreateMenuOpen}
        onClose={() => setIsCreateMenuOpen(false)}
      />
    </>
  );
}
