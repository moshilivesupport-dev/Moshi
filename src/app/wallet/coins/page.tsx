"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CheckCircle2, Coins, Loader2, Phone, ShieldCheck, Wallet, XCircle } from "lucide-react";

type CoinPack = { id: string; name: string; coins: number; price_fcfa: number; bonus: number; is_popular: boolean };

const money = (value: number) => new Intl.NumberFormat("fr-FR").format(value);

export default function CoinTopupPage() {
  const router = useRouter();
  const [reference, setReference] = useState<string | null>(null);
  const supabase = useMemo(() => createClient(), []);
  const [packs, setPacks] = useState<CoinPack[]>([]);
  const [selectedPack, setSelectedPack] = useState("");
  const [phone, setPhone] = useState("");
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("idle");
  const [creditedCoins, setCreditedCoins] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth/login"); return; }
    const [{ data: packRows }, { data: profile }, { data: wallet }] = await Promise.all([
      supabase.from("coin_packs").select("id,name,coins,price_fcfa,bonus,is_popular").eq("is_active", true).gte("price_fcfa", 750).order("sort_order", { ascending: true }),
      supabase.from("profiles").select("phone").eq("id", user.id).maybeSingle(),
      supabase.from("wallets").select("coins_balance").eq("user_id", user.id).maybeSingle(),
    ]);
    const list = (packRows || []).map((row) => ({ ...row, coins: Number(row.coins), price_fcfa: Number(row.price_fcfa), bonus: Number(row.bonus || 0), is_popular: Boolean(row.is_popular) })) as CoinPack[];
    setPacks(list);
    setSelectedPack((current) => current || list.find((item) => item.is_popular)?.id || list[0]?.id || "");
    setPhone(profile?.phone || "");
    setBalance(Number(wallet?.coins_balance || 0));
    setLoading(false);
  }, [router, supabase]);

  const checkReference = useCallback(async () => {
    if (!reference) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error: queryError } = await supabase.from("coin_topups")
      .select("status,coins,bonus,amount_xof,confirmed_at")
      .eq("merchant_transaction_id", reference).eq("user_id", user.id).maybeSingle();
    if (queryError || !data) return;
    setStatus(data.status);
    if (data.status === "paid") {
      setCreditedCoins(Number(data.coins || 0) + Number(data.bonus || 0));
      const { data: wallet } = await supabase.from("wallets").select("coins_balance").eq("user_id", user.id).maybeSingle();
      setBalance(Number(wallet?.coins_balance || 0));
    }
  }, [reference, supabase]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setReference(new URLSearchParams(window.location.search).get("reference")); }, []);
  useEffect(() => {
    if (!reference) return;
    void checkReference();
    const timer = window.setInterval(() => void checkReference(), 4000);
    return () => window.clearInterval(timer);
  }, [reference, checkReference]);

  const pack = packs.find((item) => item.id === selectedPack) || null;

  const startTopup = async () => {
    if (!pack || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/coins/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId: pack.id, phone }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Impossible de préparer le paiement.");
      if (result.payment_url) {
        window.location.assign(result.payment_url);
        return;
      }
      setStatus("pending");
      if (result.reference) router.replace(`/wallet/coins?reference=${encodeURIComponent(result.reference)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur pendant la recharge.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-[#f7f5fb] pb-[max(env(safe-area-inset-bottom),24px)] text-gray-900">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-gray-200/80 bg-white/95 px-4 py-3 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur">
        <button type="button" onClick={() => router.back()} aria-label="Retour" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100"><ArrowLeft size={19} /></button>
        <div className="min-w-0 flex-1"><h1 className="text-lg font-black">Recharger mes coins</h1><p className="text-[11px] text-gray-500">Paiement Mobile Money en FCFA</p></div>
        <div className="flex items-center gap-1 rounded-full bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-700"><Coins size={15} />{money(balance)}</div>
      </header>

      <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {reference && (
          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            {status === "paid" ? (
              <div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-500" /><div><h2 className="font-extrabold text-emerald-700">Recharge confirmée</h2><p className="mt-1 text-sm text-gray-600">{money(creditedCoins)} coins ont été crédités dans ton portefeuille.</p><p className="mt-1 text-xs text-gray-400">Solde actuel : {money(balance)} coins</p></div></div>
            ) : status === "failed" || status === "expired" ? (
              <div className="flex items-start gap-3"><XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-500" /><div><h2 className="font-extrabold text-rose-700">Paiement non confirmé</h2><p className="mt-1 text-sm text-gray-600">Aucun coin n’a été crédité. Tu peux lancer une nouvelle recharge.</p></div></div>
            ) : (
              <div className="flex items-start gap-3"><Loader2 className="mt-0.5 h-6 w-6 shrink-0 animate-spin text-violet-600" /><div><h2 className="font-extrabold">Paiement en attente</h2><p className="mt-1 text-sm text-gray-600">Valide la demande sur ton téléphone. Moshi attend la confirmation sécurisée de CinetPay.</p></div></div>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-violet-500 to-sky-500 text-white"><Wallet size={20} /></div><div><h2 className="font-extrabold">Choisis ton pack</h2><p className="text-xs text-gray-500">1 000 coins = 750 FCFA</p></div></div>
          {loading ? <div className="flex justify-center py-8"><Loader2 className="animate-spin text-violet-600" /></div> : (
            <div className="grid grid-cols-2 gap-2">
              {packs.map((item) => (
                <button key={item.id} type="button" onClick={() => setSelectedPack(item.id)} aria-pressed={selectedPack === item.id} className={`relative rounded-xl border p-3 text-left transition ${selectedPack === item.id ? "border-violet-500 bg-violet-50 ring-2 ring-violet-200" : "border-gray-200 bg-white"}`}>
                  {item.is_popular && <span className="absolute -top-2 right-2 rounded-full bg-gradient-to-r from-fuchsia-500 to-violet-500 px-2 py-0.5 text-[8px] font-black text-white">POPULAIRE</span>}
                  <span className="block text-lg font-black">{money(item.coins + item.bonus)}</span>
                  <span className="text-[10px] text-gray-500">coins</span>
                  <span className="mt-2 block text-sm font-extrabold text-violet-700">{money(item.price_fcfa)} FCFA</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
          <label htmlFor="coin-topup-phone" className="mb-2 flex items-center gap-2 text-sm font-extrabold"><Phone size={16} className="text-violet-600" /> Numéro Mobile Money</label>
          <input id="coin-topup-phone" type="tel" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+228 90 00 00 00" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100" />
          <p className="mt-2 text-[10px] leading-relaxed text-gray-500">Au Togo, CinetPay prend en charge TMoney et Moov Money selon la disponibilité de l’opérateur.</p>
          {error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
          <button type="button" onClick={() => void startTopup()} disabled={!pack || submitting || loading || !phone.trim()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-violet-500 to-sky-500 px-4 py-3.5 text-sm font-extrabold text-white shadow-lg disabled:cursor-not-allowed disabled:opacity-50">
            {submitting ? <Loader2 size={17} className="animate-spin" /> : <Coins size={17} />}
            {submitting ? "Préparation…" : pack ? `Payer ${money(pack.price_fcfa)} FCFA` : "Choisir un pack"}
          </button>
        </section>

        <div className="flex items-start gap-3 rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" /><p className="text-[11px] leading-relaxed text-emerald-800">Les coins sont ajoutés uniquement après confirmation serveur du paiement CinetPay. Une notification répétée ne peut pas créditer deux fois le même achat.</p></div>
      </div>
    </main>
  );
}
