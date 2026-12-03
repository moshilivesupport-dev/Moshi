"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, Search, Sparkles } from "lucide-react";
import MoshiAppHeader from "@/components/layout/MoshiAppHeader";
import MoshiLiveFeed from "@/components/home/MoshiLiveFeed";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";

type HomeTab = "Pour toi" | "Abonnements";

const categories = ["Tout", "Musique", "Discussion", "Mode", "Beauté", "Cuisine", "Jeux", "Sport"];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<HomeTab>("Pour toi");
  const [activeCategory, setActiveCategory] = useState("Tout");
  const [unreadNotifications, setUnreadNotifications] = useState<number | null>(null);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const refreshUnread = async (userId: string) => {
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null);

      if (error) {
        console.error("Compteur de notifications impossible à charger :", error);
        if (active) setUnreadNotifications(null);
        return;
      }
      if (active) setUnreadNotifications(count ?? 0);
    };

    const initialize = async () => {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error) {
        console.error("Authentification des notifications impossible :", error);
        if (active) setUnreadNotifications(null);
        return;
      }
      if (!user) {
        if (active) setUnreadNotifications(0);
        return;
      }

      await refreshUnread(user.id);
      if (!active) return;

      channel = supabase
        .channel(`home-notifications-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${user.id}`,
          },
          () => void refreshUnread(user.id)
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.error("Temps réel des notifications indisponible sur l'accueil.");
          }
        });
    };

    void initialize();
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase]);

  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-[calc(132px+env(safe-area-inset-bottom))] text-moshi-text">
      <MoshiAppHeader
        actions={<>
          <Link href="/search" aria-label="Rechercher" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700"><Search className="h-5 w-5" /></Link>
          <Link href="/notifications" aria-label={unreadNotifications && unreadNotifications > 0 ? `Notifications, ${unreadNotifications} non lues` : "Notifications"} className="relative flex h-10 w-10 items-center justify-center rounded-full bg-gray-50 text-gray-700">
            <Bell className="h-5 w-5" />
            {unreadNotifications !== null && unreadNotifications > 0 && (
              <span className="absolute -right-1 -top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
                {unreadNotifications > 99 ? "99+" : unreadNotifications}
              </span>
            )}
          </Link>
        </>}
      >
        <div className="mt-3 flex items-center gap-6">
          {(["Pour toi", "Abonnements"] as HomeTab[]).map(tab => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={cn("relative pb-1 text-sm font-bold transition-colors", activeTab === tab ? "text-gray-900" : "text-gray-400")}>
              {tab}
              {activeTab === tab && <span className="moshi-gradient absolute -bottom-px left-0 right-0 h-[3px] rounded-full" />}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {categories.map(category => <button key={category} type="button" onClick={() => setActiveCategory(category)} className={cn("shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition", activeCategory === category ? "moshi-gradient text-white shadow-sm" : "bg-gray-100 text-gray-600")}>{category}</button>)}
        </div>
      </MoshiAppHeader>

      <section className="mx-auto max-w-2xl">
        <MoshiLiveFeed mode={activeTab === "Pour toi" ? "all" : "following"} categoryFilter={activeCategory} />
      </section>
      <div className="pointer-events-none fixed bottom-[106px] right-4 z-30 hidden sm:block">
        <div className="flex items-center gap-2 rounded-full bg-white/90 px-3 py-2 text-[10px] font-semibold text-gray-400 shadow-sm"><Sparkles className="h-3 w-3 text-purple-400" /> MOSHI LIVE</div>
      </div>
    </main>
  );
}
