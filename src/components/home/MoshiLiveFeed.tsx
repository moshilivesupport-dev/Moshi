
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Users, PlayCircle, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface Live {
  id: string;
  title: string;
  host_id: string;
  viewer_count: number | null;
  product_id?: string | null;
  product?: { title: string; price: number; currency: string | null; image: string | null } | null;
  profiles: {
    username: string | null;
    avatar_url: string | null;
    full_name: string | null;
  } | null;
}

function formatCompact(value: number) {
  return new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 })
    .format(Math.max(0, Number(value) || 0))
    .replace(/\u00a0/g, " ");
}

export default function MoshiLiveFeed({ mode = "all", categoryFilter = "Tout" }: { mode?: "all" | "following"; categoryFilter?: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [lives, setLives] = useState<Live[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const pageRef = useRef(0);
  const touchStartY = useRef<number | null>(null);

  const loadLives = useCallback(async (silent = false, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      setError("");

      let followedIds: string[] | null = null;
      if (mode === "following") {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setLives([]);
          setHasMore(false);
          setError("Connecte-toi pour voir les lives des comptes que tu suis.");
          return;
        }
        const { data: follows, error: followsError } = await supabase
          .from("follows").select("following_id").eq("follower_id", user.id);
        if (followsError) throw followsError;
        followedIds = [...new Set((follows || []).map(row => row.following_id))];
        if (!followedIds.length) {
          setLives([]);
          setHasMore(false);
          pageRef.current = 0;
          return;
        }
      }

      let livesQuery = supabase
        .from("lives")
        .select("id, title, host_id, viewer_count, product_id, created_at")
        .eq("status", "live")
        .order("created_at", { ascending: false });
      if (followedIds) livesQuery = livesQuery.in("host_id", followedIds);
      if (categoryFilter !== "Tout") {
        const { data: categories, error: categoriesError } = await supabase
          .from("categories").select("id").ilike("name", `%${categoryFilter}%`);
        if (categoriesError) throw categoriesError;
        const categoryIds = (categories || []).map(category => category.id);
        if (!categoryIds.length) {
          setLives([]);
          setHasMore(false);
          pageRef.current = 0;
          return;
        }
        const { data: categoryProducts, error: categoryProductsError } = await supabase
          .from("products").select("id").in("category_id", categoryIds);
        if (categoryProductsError) throw categoryProductsError;
        const categoryProductIds = (categoryProducts || []).map(product => product.id);
        if (!categoryProductIds.length) {
          setLives([]);
          setHasMore(false);
          pageRef.current = 0;
          return;
        }
        livesQuery = livesQuery.in("product_id", categoryProductIds);
      }
      const pageStart = append ? pageRef.current * 30 : 0;
      const { data, error: livesError } = await livesQuery.range(pageStart, pageStart + 29);

      if (livesError) throw livesError;

      const liveRows = data || [];
      const hostIds = [...new Set(liveRows.map((live) => live.host_id))];

      const profilesMap: Record<
        string,
        Live["profiles"]
      > = {};

      if (hostIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, username, avatar_url, full_name")
          .in("id", hostIds);

        if (profilesError) throw profilesError;

        (profiles || []).forEach((profile) => {
          profilesMap[profile.id] = {
            username: profile.username,
            avatar_url: profile.avatar_url,
            full_name: profile.full_name,
          };
        });
      }

      const productIds = [...new Set((liveRows || []).map(live => live.product_id).filter((id): id is string => Boolean(id)))];
      const productsMap: Record<string, { title: string; price: number; currency: string | null; image: string | null }> = {};
      if (productIds.length) {
        const { data: products, error: productsError } = await supabase
          .from("products").select("id,title,price,currency,images").in("id", productIds);
        if (productsError) throw productsError;
        (products || []).forEach(product => {
          const images = Array.isArray(product.images) ? product.images : [];
          const firstImage = images.find((item: unknown): item is string => typeof item === "string") || null;
          productsMap[product.id] = { title: product.title, price: Number(product.price) || 0, currency: product.currency, image: firstImage };
        });
      }

      const mappedLives: Live[] = liveRows.map((live) => ({
        id: live.id,
        title: live.title || "Live en direct",
        host_id: live.host_id,
        viewer_count: live.viewer_count || 0,
        product_id: live.product_id,
        product: live.product_id ? productsMap[live.product_id] || null : null,
        profiles: profilesMap[live.host_id] || null,
      }));
      setHasMore(liveRows.length === 30);
      pageRef.current = append ? pageRef.current + 1 : 1;
      if (append) {
        setLives(current => {
          const existing = new Set(current.map(item => item.id));
          return [...current, ...mappedLives.filter(item => !existing.has(item.id))];
        });
      } else {
        setLives(mappedLives);
      }
    } catch (err) {
      console.error("Erreur chargement Moshi Live :", err);
      setError("Impossible de charger les lives. Réessaie.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, [supabase, mode, categoryFilter]);

  useEffect(() => {
    const handleScroll = () => {
      const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 500;
      if (nearBottom && hasMore && !loadingMore && !loading && !refreshing) void loadLives(true, true);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [hasMore, loadingMore, loading, refreshing, loadLives]);

  useEffect(() => {
    void loadLives();

    // Actualisation de secours toutes les 12 secondes.
    const interval = window.setInterval(() => {
      void loadLives(true);
    }, 12000);

    // Actualisation immédiate lorsqu'un live démarre ou se termine.
    const channel = supabase
      .channel("moshi-live-list")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "lives",
        },
        () => {
          void loadLives(true);
        }
      )
      .subscribe();

    return () => {
      window.clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [loadLives, supabase]);

  if (loading) {
    return (
      <div className="min-h-[60dvh] bg-moshi-bg px-4 pb-[calc(132px+env(safe-area-inset-bottom))] pt-5">
        <div className="mb-5 h-6 w-32 animate-pulse rounded-lg bg-gray-200" />
        <div className="mb-5 flex gap-3 overflow-hidden">
          {[1,2,3,4].map(n => <div key={n} className="h-[62px] w-[62px] shrink-0 animate-pulse rounded-full bg-gray-200" />)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[1,2,3,4,5,6].map(n => <div key={n} className="aspect-[4/5] animate-pulse rounded-2xl bg-white shadow-sm"><div className="h-full rounded-2xl bg-gradient-to-b from-gray-100 to-gray-200" /></div>)}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[70dvh] overflow-y-auto bg-moshi-bg px-4 pb-[calc(132px+env(safe-area-inset-bottom))] pt-5" onTouchStart={event => { if (window.scrollY === 0) touchStartY.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={event => { const start = touchStartY.current; touchStartY.current = null; const end = event.changedTouches[0]?.clientY; if (start !== null && end !== undefined && end - start > 70 && window.scrollY === 0 && !refreshing) void loadLives(true); }}>
      <div className="mb-5 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
            <h1 className="text-lg font-extrabold text-gray-900">
              Moshi Live
            </h1>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {formatCompact(lives.length)} direct{lives.length > 1 ? "s" : ""} en cours
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadLives(true)}
          disabled={refreshing}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-gray-600 shadow-sm disabled:opacity-50"
          aria-label="Actualiser les lives"
        >
          <RefreshCw
            size={18}
            className={refreshing ? "animate-spin" : ""}
          />
        </button>
      </div>

      {lives.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-3 text-sm font-extrabold text-gray-900">En direct</h2>
          <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {lives.map((live) => {
              const hostName = live.profiles?.full_name || live.profiles?.username || "Diffuseur";
              return <Link key={live.id} href={`/live/${live.id}`} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                <span className="relative h-[62px] w-[62px] rounded-full bg-gradient-to-br from-[#FF8FB1] via-[#9D7BEA] to-[#60A5FA] p-[3px]">
                  <span className="relative block h-full w-full overflow-hidden rounded-full border-2 border-white bg-gray-100">
                    {live.profiles?.avatar_url ? <Image src={live.profiles.avatar_url} alt={hostName} fill unoptimized className="object-cover" /> : <span className="flex h-full items-center justify-center text-sm font-bold text-purple-600">{hostName.charAt(0).toUpperCase()}</span>}
                  </span>
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-rose-500 px-2 py-0.5 text-[8px] font-extrabold text-white">LIVE</span>
                </span>
                <span className="w-full truncate text-center text-[10px] font-semibold text-gray-600">{hostName}</span>
              </Link>;
            })}
          </div>
        </section>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-red-100 bg-red-50 p-3">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => void loadLives()}
            className="mt-2 text-xs font-bold text-red-700 underline"
          >
            Réessayer
          </button>
        </div>
      )}

      {lives.length === 0 ? (
        <div className="flex min-h-[42vh] flex-col items-center justify-center rounded-3xl border border-dashed border-gray-200 bg-white px-5 text-center">
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-purple-50">
            <PlayCircle size={42} className="text-moshi-purple/60" />
          </div>

          <h2 className="text-base font-bold text-gray-900">
            Aucun live pour le moment
          </h2>

          <p className="mt-2 max-w-[250px] text-sm text-gray-500">
            {mode === "following" ? "Les lives des créateurs que tu suis apparaîtront ici." : "Les diffusions en direct apparaîtront ici dès leur démarrage."}
          </p>

          <Link
            href="/live/start"
            className="moshi-gradient mt-5 rounded-full px-6 py-3 text-sm font-bold text-white"
          >
            Lancer un live
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {lives.map((live) => {
            const hostName =
              live.profiles?.full_name ||
              live.profiles?.username ||
              "Diffuseur";

            return (
              <Link
                href={`/live/${live.id}`}
                key={live.id}
                className={`group relative aspect-[4/5] overflow-hidden rounded-2xl border bg-white shadow-sm ring-1 transition-transform duration-200 active:scale-[0.99] ${mode === "following" ? "border-purple-200 ring-purple-100" : "border-white ring-gray-100"}`}
              >
                {live.product?.image ? (
                  <Image src={live.product.image} alt={live.product.title} fill unoptimized className="object-cover opacity-90 transition-transform duration-300 group-hover:scale-105" />
                ) : live.profiles?.avatar_url ? (
                  <Image
                    src={live.profiles.avatar_url}
                    alt={hostName}
                    fill
                    unoptimized
                    className="object-cover opacity-80 transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-purple-300 via-pink-200 to-blue-300" />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/5 to-black/10" />

                <div className="absolute left-2 top-2 flex items-center gap-1.5">
                  <span className="flex items-center gap-1 rounded-full bg-red-600 px-2 py-1 text-[10px] font-extrabold text-white">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                    LIVE
                  </span>

                  <span className="flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[10px] font-bold text-white backdrop-blur">
                    <Users size={11} />
                    {formatCompact(Number(live.viewer_count || 0))}
                  </span>
                </div>

                <div className="absolute bottom-3 left-3 right-3">
                  <div className="mb-2 flex items-center gap-2">
                    <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border-2 border-white bg-zinc-800">
                      {live.profiles?.avatar_url ? (
                        <Image
                          src={live.profiles.avatar_url}
                          alt={hostName}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs font-bold text-white">
                          {hostName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <p className="truncate text-xs font-bold text-white">
                      {hostName}
                    </p>
                  </div>

                  <p className="line-clamp-2 text-xs font-semibold text-white/90">
                    {live.title}
                  </p>
                  {live.product && live.product.currency === "XOF" && <span className="mt-1 inline-flex rounded-full bg-white/95 px-2 py-1 text-[10px] font-extrabold text-gray-900">{live.product.price.toLocaleString("fr-FR")} FCFA</span>}

                  <div className="mt-3 rounded-full bg-white px-3 py-2 text-center text-[10px] font-extrabold text-black">
                    REJOINDRE
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {loadingMore && <div className="flex justify-center py-5"><span className="h-6 w-6 animate-spin rounded-full border-2 border-purple-300 border-t-transparent" /></div>}
    </div>
  );
}
