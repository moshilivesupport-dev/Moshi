import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileImage, Volume2, Sparkles } from "lucide-react";
import { requireAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type GiftAssetRow = {
  id: string;
  name: string;
  price: number;
  has_icon_url: boolean;
  has_animation_url: boolean;
  has_sound_url: boolean;
  tier_name: string | null;
  type_animation: string | null;
};

export default async function AdminGiftAssetsPage() {
  const auth = await requireAdmin();
  if (!auth.ok) redirect(auth.status === 401 ? "/auth/login" : "/");

  const { data, error } = await auth.adminClient
    .from("admin_gift_asset_coverage")
    .select("id,name,price,has_icon_url,has_animation_url,has_sound_url,tier_name,type_animation")
    .eq("is_active", true)
    .order("price", { ascending: true });

  const rows = (data || []) as GiftAssetRow[];
  const missing = rows.filter((row) => !row.has_icon_url || !row.has_animation_url || !row.has_sound_url);

  return (
    <main className="min-h-screen bg-[#080611] px-4 py-7 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-violet-500/15 p-3 text-violet-300"><FileImage size={26}/></div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-violet-300">Moshi Administration</p>
              <h1 className="text-2xl font-black">Couverture des cadeaux</h1>
              <p className="mt-1 text-xs text-white/50">Inventaire des fichiers des cadeaux actifs et palier calculé selon le prix.</p>
            </div>
          </div>
          <Link href="/admin" className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white/70"><ArrowLeft size={16}/> Administration</Link>
        </header>

        {error ? (
          <div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
            Rapport indisponible : {error.message}. Vérifie que la migration 20261206095000 a été exécutée.
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><p className="text-xs text-white/50">Cadeaux actifs</p><p className="mt-1 text-2xl font-black tabular-nums">{rows.length}</p></div>
              <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4"><p className="text-xs text-white/50">Assets manquants</p><p className="mt-1 text-2xl font-black tabular-nums text-amber-300">{missing.length}</p></div>
              <div className="col-span-2 rounded-2xl border border-white/10 bg-white/[.04] p-4 sm:col-span-1"><p className="text-xs text-white/50">Assets complets</p><p className="mt-1 text-2xl font-black tabular-nums text-emerald-300">{rows.length - missing.length}</p></div>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-white/[.06] text-[10px] uppercase tracking-wider text-white/55">
                  <tr><th className="px-4 py-3">Cadeau</th><th className="px-4 py-3">Coins</th><th className="px-4 py-3">Palier calculé</th><th className="px-4 py-3"><FileImage className="inline" size={13}/> icon_url</th><th className="px-4 py-3"><Sparkles className="inline" size={13}/> animation_url</th><th className="px-4 py-3"><Volume2 className="inline" size={13}/> sound_url</th></tr>
                </thead>
                <tbody className="divide-y divide-white/[.07]">
                  {rows.map((row) => <tr key={row.id} className="hover:bg-white/[.025]">
                    <td className="px-4 py-3"><span className="block font-bold text-white">{row.name}</span><span className="mt-0.5 block font-mono text-[9px] text-white/35">{row.id}</span></td>
                    <td className="px-4 py-3 tabular-nums">{Number(row.price).toLocaleString("fr-FR")}</td>
                    <td className="px-4 py-3"><span className="font-semibold">{row.tier_name || "Hors palier"}</span><span className="block text-[9px] text-white/40">{row.type_animation || "—"}</span></td>
                    {[row.has_icon_url,row.has_animation_url,row.has_sound_url].map((present,index) => <td key={index} className={present ? "px-4 py-3 font-bold text-emerald-300" : "px-4 py-3 font-bold text-rose-300"}>{present ? "Oui" : "Non"}</td>)}
                  </tr>)}
                  {!rows.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-white/45">Aucun cadeau actif.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
