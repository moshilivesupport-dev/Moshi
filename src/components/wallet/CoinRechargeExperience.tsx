"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Check, ChevronDown, Loader2, ShieldCheck, Smartphone, X } from "lucide-react";

type Pack = { id: string; name: string; coins: number; bonus: number; price_fcfa: number; tag: string | null; is_popular: boolean; sort_order: number };
type Offer = { is_active: boolean; bonus_percent: number; bonus_max_coins: number; gift_count: number; gift_release_hours: number; gift_validity_days: number; duration_days: number; offer_starts_at: string | null };
type Economy = { coin_value_numerator: number; coin_value_denominator: number; min_purchase_coins: number };
type OperatorCode = "TMONEY_TG" | "MOOV_TG";
type Props = { isOpen?: boolean; onClose?: () => void; initialGiftPrice?: number; onSuccess?: (balance: number) => void; fullPage?: boolean };

const money = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const COIN_GRADIENT = "bg-gradient-to-r from-fuchsia-500 via-violet-500 to-sky-500";

function CoinMark({ size = 27 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0"><defs><linearGradient id="moshi-recharge-gold" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FFF4B4"/><stop offset=".5" stopColor="#F5BD43"/><stop offset="1" stopColor="#B66B17"/></linearGradient></defs><circle cx="16" cy="16" r="14" fill="url(#moshi-recharge-gold)" stroke="#FFE7A0" strokeWidth="1.5"/><circle cx="16" cy="16" r="10.5" fill="none" stroke="#9B5B17" strokeOpacity=".7"/><path d="M10.5 11.5v9m0-9 5.5 6 5.5-6v9" fill="none" stroke="#8C4D12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><path d="M7 9Q13 2 22 7" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="2" strokeLinecap="round"/></svg>;
}

export default function CoinRechargeExperience({ isOpen = true, onClose, initialGiftPrice = 0, onSuccess, fullPage = false }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const touchY = useRef<number | null>(null);
  const processedPaidReferenceRef = useRef<string | null>(null);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [economy, setEconomy] = useState<Economy | null>(null);
  const [offerVisible, setOfferVisible] = useState(false);
  const [offerEndsAt, setOfferEndsAt] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [customSelected, setCustomSelected] = useState(false);
  const [customCoins, setCustomCoins] = useState(0);
  const [balance, setBalance] = useState(0);
  const [purchasedBalance, setPurchasedBalance] = useState(0);
  const [bonusBalance, setBonusBalance] = useState(0);
  const [earnedCoinsBalance, setEarnedCoinsBalance] = useState(0);
  const [coinDebtBalance, setCoinDebtBalance] = useState(0);
  const [debtRecovered, setDebtRecovered] = useState(0);
  const [creditedCoins, setCreditedCoins] = useState(0);
  const [phone, setPhone] = useState("");
  const [operator, setOperator] = useState<OperatorCode>("TMONEY_TG");
  const [availableOperators, setAvailableOperators] = useState<OperatorCode[]>([]);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState("");
  const [paymentExpiresAt, setPaymentExpiresAt] = useState<number | null>(null);
  const [paymentCountdown, setPaymentCountdown] = useState("");

  const load = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/auth/login"); return; }
    const [{ data: packRows }, { data: profile }, { data: wallet }, { data: prior }, { data: offerRow }, { data: economyRow }] = await Promise.all([
      supabase.from("coin_packs").select("id,name,coins,bonus,price_fcfa,tag,is_popular,sort_order").eq("is_active", true).order("sort_order", { ascending: true }),
      supabase.from("profiles").select("phone,created_at").eq("id", user.id).maybeSingle(),
      supabase.from("wallets").select("coins_balance,purchased_coins_balance,bonus_coins_balance,earned_coins_balance,coin_debt_balance").eq("user_id", user.id).maybeSingle(),
      supabase.from("coin_topups").select("id").eq("user_id", user.id).eq("status", "paid").limit(1),
      supabase.from("recharge_offers").select("is_active,bonus_percent,bonus_max_coins,gift_count,gift_release_hours,gift_validity_days,duration_days,offer_starts_at").eq("id", true).maybeSingle(),
      supabase.from("coin_economy_config").select("coin_value_numerator,coin_value_denominator,min_purchase_coins").eq("id", true).maybeSingle(),
    ]);
    const list = (packRows || []).map((p) => ({ ...p, coins: Number(p.coins), bonus: Number(p.bonus || 0), price_fcfa: Number(p.price_fcfa), tag: p.tag || null, is_popular: Boolean(p.is_popular), sort_order: Number(p.sort_order || 0) })) as Pack[];
    setPacks(list);

    setEconomy(economyRow ? { coin_value_numerator: Number(economyRow.coin_value_numerator), coin_value_denominator: Number(economyRow.coin_value_denominator), min_purchase_coins: Number(economyRow.min_purchase_coins) } : null);
    if (economyRow) setCustomCoins(Number(economyRow.min_purchase_coins));
    else setError("La configuration des coins est indisponible. Réessaie plus tard.");

    setBalance(Number(wallet?.coins_balance || 0));
    setPurchasedBalance(Number(wallet?.purchased_coins_balance || 0));
    setBonusBalance(Number(wallet?.bonus_coins_balance || 0));
    setEarnedCoinsBalance(Number(wallet?.earned_coins_balance || 0));
    setCoinDebtBalance(Number(wallet?.coin_debt_balance || 0));
    setPhone(profile?.phone || "");
    const activeOffer = offerRow as Offer | null;
    const offerStart = activeOffer?.offer_starts_at ? new Date(activeOffer.offer_starts_at).getTime() : profile?.created_at ? new Date(profile.created_at).getTime() : 0;
    const startAt = Math.max(offerStart, profile?.created_at ? new Date(profile.created_at).getTime() : 0);
    const end = startAt && activeOffer ? startAt + Number(activeOffer.duration_days || 0) * 86400000 : 0;
    let phoneEligible = false;
    try {
      const eligibilityResponse = await fetch("/api/coins/topup/eligibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: profile?.phone || "" }),
      });
      const eligibility = await eligibilityResponse.json();
      phoneEligible = Boolean(eligibilityResponse.ok && eligibility.eligible);
      const operators = (eligibility.availableOperators || []).filter((code: string): code is OperatorCode => code === "TMONEY_TG" || code === "MOOV_TG");
      setAvailableOperators(operators);
      if (operators.length) setOperator((current) => operators.includes(current) ? current : operators[0]);
      else setError("Aucun moyen de paiement Mobile Money n’est actif pour le moment.");
    } catch {
      phoneEligible = false;
      setAvailableOperators([]);
      setError("Impossible de charger les moyens de paiement. Réessaie plus tard.");
    }
    const visible = Boolean(activeOffer?.is_active && !(prior || []).length && end > Date.now() && phoneEligible);
    setOffer(activeOffer);
    setOfferVisible(visible);
    setOfferEndsAt(visible ? end : null);
    if (initialGiftPrice > 0) setCustomSelected(false);
    setSelectedId((current) => {
      const coversGift = (p: Pack) => p.coins + p.bonus + (visible ? Math.min(Math.floor(p.coins * Number(activeOffer?.bonus_percent || 0) / 100), Number(activeOffer?.bonus_max_coins || 0)) : 0) >= initialGiftPrice;
      const minimumForGift = initialGiftPrice > 0
        ? [...list].filter(coversGift).sort((a, b) => a.coins - b.coins || a.price_fcfa - b.price_fcfa)[0]?.id
        : undefined;
      if (initialGiftPrice > 0) return minimumForGift || [...list].sort((a, b) => b.coins - a.coins)[0]?.id || list.find((p) => p.is_popular)?.id || "";
      return current || list.find((p) => p.is_popular)?.id || list[0]?.id || "";
    });
    setLoading(false);
  }, [initialGiftPrice, isOpen, router, supabase]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!offerEndsAt) return;
    const tick = () => {
      const diff = Math.max(0, offerEndsAt - Date.now());
      if (!diff) { setOfferVisible(false); setRemaining(""); return; }
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      setRemaining(days ? `Se termine dans ${days} j ${hours} h` : `Se termine dans ${hours} h`);
    };
    tick();
    const timer = window.setInterval(tick, 60000);
    return () => window.clearInterval(timer);
  }, [offerEndsAt]);

  useEffect(() => {
    if (!paymentExpiresAt || paymentStatus !== "pending") return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((paymentExpiresAt - Date.now()) / 1000));
      if (!seconds) { setPaymentCountdown("Délai dépassé — une confirmation tardive sera tout de même prise en compte."); return; }
      const minutes = Math.floor(seconds / 60);
      const rest = seconds % 60;
      setPaymentCountdown(`Temps restant : ${minutes} min ${String(rest).padStart(2, "0")} s`);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [paymentExpiresAt, paymentStatus]);

  const selected = packs.find((p) => p.id === selectedId) || null;
  const minimumCoins = Number(economy?.min_purchase_coins || 0);
  const safeCustomCoins = economy ? Math.max(minimumCoins, Math.floor(customCoins)) : 0;
  const firstBonus = offerVisible && selected ? Math.min(Math.floor(selected.coins * Number(offer?.bonus_percent || 0) / 100), Number(offer?.bonus_max_coins || 0)) : 0;
  const customPrice = economy ? Math.ceil(safeCustomCoins * Number(economy.coin_value_numerator) / Number(economy.coin_value_denominator)) : 0;
  const customBonus = offerVisible ? Math.min(Math.floor(safeCustomCoins * Number(offer?.bonus_percent || 0) / 100), Number(offer?.bonus_max_coins || 0)) : 0;
  const customTotal = safeCustomCoins + customBonus;
  const totalCoins = customSelected ? customTotal : selected ? selected.coins + selected.bonus + firstBonus : 0;
  const payablePrice = customSelected ? customPrice : selected?.price_fcfa || 0;
  const netCoinsAfterDebt = Math.max(0, totalCoins - coinDebtBalance);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("reference");
    if (ref) { setReference(ref); setPaymentStatus("pending"); }
  }, []);

  const checkStatus = useCallback(async () => {
    if (!reference) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from("coin_topups").select("status,coins,bonus,offer_bonus,debt_recovered,pack_id,expires_at").eq("merchant_transaction_id", reference).eq("user_id", user.id).maybeSingle();
    if (!data) return;
    setPaymentStatus(data.status);
    setPaymentExpiresAt(data.expires_at ? new Date(data.expires_at).getTime() : null);
    if (data.pack_id) setSelectedId(data.pack_id);
    if (data.status === "paid" || data.status === "refunded") {
      setOfferVisible(false);
      setOfferEndsAt(null);
      setRemaining("");
      const { data: wallet } = await supabase.from("wallets").select("coins_balance,purchased_coins_balance,bonus_coins_balance,earned_coins_balance,coin_debt_balance").eq("user_id", user.id).maybeSingle();
      const nextBalance = Number(wallet?.coins_balance || 0);
      setBalance(nextBalance);
      setPurchasedBalance(Number(wallet?.purchased_coins_balance || 0));
      setBonusBalance(Number(wallet?.bonus_coins_balance || 0));
      setEarnedCoinsBalance(Number(wallet?.earned_coins_balance || 0));
      setCoinDebtBalance(Number(wallet?.coin_debt_balance || 0));
      if (data.status === "paid") {
        setDebtRecovered(Number(data.debt_recovered || 0));
        setCreditedCoins(Math.max(0, Number(data.coins || 0) + Number(data.bonus || 0) + Number(data.offer_bonus || 0) - Number(data.debt_recovered || 0)));
        if (processedPaidReferenceRef.current !== reference) {
          processedPaidReferenceRef.current = reference;
          onSuccess?.(nextBalance);
        }
      }
    }
  }, [onSuccess, reference, supabase]);
  useEffect(() => {
    if (!reference) return;
    void checkStatus();
    const timer = window.setInterval(() => void checkStatus(), 3500);
    return () => window.clearInterval(timer);
  }, [checkStatus, reference]);

  const beginPayment = async () => {
    if ((!selected && !customSelected) || submitting || !phone.trim() || !availableOperators.includes(operator)) return;
    setSubmitting(true); setError("");
    try {
      const response = await fetch("/api/coins/topup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(customSelected ? { customCoins: safeCustomCoins, phone, operator } : { packId: selected?.id, phone, operator }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Impossible de préparer le paiement.");
      if (result.reference) { setReference(result.reference); setPaymentStatus("pending"); }
      if (Number(result.offer_bonus || 0) <= 0) setOfferVisible(false);
      if (result.payment_url) window.location.assign(result.payment_url);
      else setPaymentOpen(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Erreur pendant le paiement."); }
    finally { setSubmitting(false); }
  };

  const cancelPayment = async () => {
    if (!reference) { setPaymentOpen(false); return; }
    try {
      const response = await fetch(`/api/coins/topup?reference=${encodeURIComponent(reference)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Impossible d’annuler la demande.");
      if (result.cancelled) setPaymentStatus("cancelled");
      else await checkStatus();
      setPaymentOpen(false);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "Impossible d’annuler la demande.");
    }
  };

  if (!isOpen) return null;
  const sheetClass = fullPage ? "min-h-[100dvh]" : "fixed inset-x-0 bottom-0 z-[90] h-[90dvh] max-h-[94dvh] rounded-t-[30px]";
  const closeSheet = () => { if (fullPage) router.back(); else onClose?.(); };

  return (
    <>
      {!fullPage && <button aria-label="Fermer la recharge" onClick={closeSheet} className="fixed inset-0 z-[89] bg-black/60 backdrop-blur-[2px]" />}
      <section role="dialog" aria-modal="true" aria-label="Recharger les coins Moshi" className={`${sheetClass} flex flex-col overflow-hidden bg-[#F7F5FC] text-[#17152D] shadow-[0_-20px_70px_rgba(14,8,35,.3)]`}>
        {!fullPage && <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[#C9C4D7]" onTouchStart={(e) => { touchY.current = e.touches[0]?.clientY ?? null; }} onTouchEnd={(e) => { const end = e.changedTouches[0]?.clientY ?? 0; if (touchY.current !== null && end-touchY.current > 65) closeSheet(); touchY.current=null; }} />}
        <div className="shrink-0 flex items-center justify-between px-4 py-2" onTouchStart={(e) => { touchY.current = e.touches[0]?.clientY ?? null; }} onTouchEnd={(e) => { const end = e.changedTouches[0]?.clientY ?? 0; if (touchY.current !== null && end - touchY.current > 65) closeSheet(); touchY.current = null; }}>
          <div><span className="block text-[15px] font-black">Recharger</span><span className="block text-[10px] text-[#77748B]">Solde : {money(balance)} coins</span><span className="block text-[9px] text-[#8B879B]">{money(purchasedBalance)} achetés · {money(bonusBalance)} bonus · {money(earnedCoinsBalance)} convertis</span>{coinDebtBalance > 0 && <span className="block text-[9px] font-semibold text-violet-700">{money(coinDebtBalance)} coins à régulariser sur les prochaines recharges</span>}</div>
          {!offerVisible && <button onClick={closeSheet} aria-label="Fermer" className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#24213E] shadow-sm"><X size={18}/></button> }
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
          {offerVisible ? (
            <div className={`relative overflow-hidden rounded-[24px] ${COIN_GRADIENT} px-4 pb-4 pt-5 text-white shadow-lg`}>
              <div className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/15 blur-2xl"/><div className="pointer-events-none absolute bottom-0 right-16 h-20 w-20 rounded-full bg-amber-200/30 blur-xl"/>
              <div className="relative z-10 flex items-start justify-between gap-2 pr-9"><div><h1 className="text-[20px] font-black leading-tight">Offre de première recharge</h1><p className="mt-1 text-xs font-semibold text-white/85">Bonus Moshi à durée limitée</p></div><div className="flex gap-1 opacity-90"><CoinMark size={25}/><CoinMark size={19}/></div></div><button onClick={closeSheet} aria-label="Fermer la recharge" className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white ring-1 ring-white/35"><X size={17}/></button>
              {remaining && <span className="relative mt-3 inline-flex rounded-full bg-white/20 px-3 py-1.5 text-[10px] font-extrabold text-white ring-1 ring-white/25">{remaining}</span>}
            </div>
          ) : <div className={`rounded-[20px] ${COIN_GRADIENT} px-4 py-3 text-white`}><h1 className="text-lg font-black">Obtenir des coins</h1></div>}

          {offerVisible && <section className="mt-3 rounded-[22px] bg-white p-4 shadow-[0_5px_22px_rgba(28,20,58,.07)]">
            <div className="flex items-center gap-3 py-2"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF5D9]"><CoinMark size={27}/></div><div><p className="text-sm font-extrabold">+{Number(offer?.bonus_percent || 0)} % de coins bonus</p><p className="text-[11px] text-[#77748B]">Reçois des coins en plus sur ta première recharge.</p><p className="text-[9px] text-[#9994A8]">Bonus plafonné à {money(Number(offer?.bonus_max_coins || 0))} coins.</p></div></div>
            <div className="my-2 h-px bg-[#F0EDF5]"/>
            <div className="flex items-center gap-3 py-2"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4EFFF]"><GiftIllustration/></div><div><p className="text-sm font-extrabold">Un cadeau offert dans ton sac</p><p className="text-[11px] text-[#77748B]">{Number(offer?.gift_count || 0)} petits cadeaux Moshi : le 1er tout de suite, les autres après {Number(offer?.gift_release_hours || 0)} h. Chacun est valable {Number(offer?.gift_validity_days || 0)} jours.</p></div></div>
            <div className="my-2 h-px bg-[#F0EDF5]"/>
            <div className="flex items-center gap-3 py-2"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF6FF]"><CoinMark size={27}/></div><div><p className="text-sm font-extrabold">Utilise tes coins en live</p><p className="text-[11px] text-[#77748B]">Envoie des cadeaux à tes créateurs préférés avec tes coins et tes coins bonus.</p></div></div>
          </section>}

          {error && !paymentOpen && <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-violet-700 shadow-sm">{error}</p>}

          <section className="mt-3 rounded-[22px] bg-white p-4 shadow-[0_5px_22px_rgba(28,20,58,.07)]">
            <div className="mb-3"><h2 className="text-[17px] font-black">Obtenir des coins</h2><p className="mt-1 text-[11px] text-[#77748B]">Recharge pour envoyer des cadeaux et recevoir des coins bonus</p></div>
            {loading ? <div className="flex justify-center py-8"><Loader2 className="animate-spin text-violet-600"/></div> : <div className="space-y-2">
              {packs.map((pack) => {
                const isSelected = selectedId === pack.id;
                const firstOfferBonus = offerVisible ? Math.min(Math.floor(pack.coins * Number(offer?.bonus_percent || 0) / 100), Number(offer?.bonus_max_coins || 0)) : 0;
                const totalBonus = pack.bonus + firstOfferBonus;
                return <button key={pack.id} onClick={() => { setSelectedId(pack.id); setCustomSelected(false); }} aria-pressed={isSelected} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${isSelected ? "border-violet-400 bg-[#F2EDFF] shadow-[0_0_0_1px_rgba(139,92,246,.25)]" : "border-[#EEEAF4] bg-white"}`}>
                  <CoinMark size={32}/>
                  <span className="min-w-0 flex-1"><span className="block text-[15px] font-black">{money(pack.coins)} coins</span>{firstOfferBonus>0 && <span className={`mt-1 inline-flex rounded-full ${COIN_GRADIENT} px-2 py-0.5 text-[9px] font-black text-white`}>+{Number(offer?.bonus_percent || 0)} % · {money(firstOfferBonus)} coins bonus</span>}{pack.bonus>0 && <span className="ml-1 inline-flex rounded-full bg-[#F2EDFF] px-2 py-0.5 text-[9px] font-bold text-violet-700">+{money(pack.bonus)} bonus pack</span>}{(pack.tag || (pack.is_popular ? "Populaire" : null)) && <span className="ml-1 inline-flex rounded-full bg-[#FFF2D3] px-2 py-0.5 text-[9px] font-black text-[#95621A]">{pack.tag || "Populaire"}</span>}</span>
                  <span className="shrink-0 text-right text-[13px] font-black">{money(pack.price_fcfa)}<span className="block text-[9px] font-semibold text-[#8B879B]">FCFA</span><span className="block text-[9px] font-medium text-[#77748B]">{money(pack.coins)} + {money(totalBonus)} = {money(pack.coins + totalBonus)}</span></span>
                  {isSelected && <span className="absolute sr-only">Sélectionné</span>}
                </button>;
              })}
              <button type="button" onClick={() => setCustomSelected(true)} aria-pressed={customSelected} className={`mt-2 w-full rounded-2xl border p-3 text-left transition ${customSelected ? "border-violet-400 bg-[#F2EDFF] shadow-[0_0_0_1px_rgba(139,92,246,.25)]" : "border-[#EEEAF4] bg-white"}`}>
                <div className="flex items-center justify-between gap-3"><span className="text-sm font-extrabold">Autre montant</span><span className="text-xs font-black text-[#514A73]">{money(customPrice)} FCFA</span></div>
                <div className="mt-2 flex items-center gap-2"><input aria-label="Nombre de coins personnalisé" type="number" inputMode="numeric" min={minimumCoins} step={1} value={customCoins} onChange={(event) => { const next = Number(event.target.value); setCustomCoins(Number.isFinite(next) ? Math.max(minimumCoins, Math.floor(next)) : minimumCoins); setCustomSelected(true); }} onClick={() => setCustomSelected(true)} className="min-w-0 flex-1 rounded-xl border border-[#E8E3F0] bg-white px-3 py-2 text-sm font-bold outline-none focus:border-violet-400"/><span className="text-xs font-bold text-[#77748B]">coins</span></div>
                <p className="mt-1 text-[10px] text-[#77748B]">Minimum {money(minimumCoins)} coins · Tu recevras {money(customTotal)} coins{customBonus > 0 ? ` dont ${money(customBonus)} bonus` : ""}.</p>
              </button>
            </div>}
          </section>

          {reference && <section className="mt-3 rounded-2xl bg-white p-4 shadow-sm">
            {paymentStatus === "paid" ? <div className="text-center"><div className="relative mx-auto mb-2 flex h-16 w-20 items-center justify-center"><span className="absolute left-1 top-1 h-2 w-2 rounded-full bg-fuchsia-400"/><span className="absolute right-2 top-0 h-2.5 w-2.5 rounded-full bg-sky-400"/><span className="absolute bottom-1 left-3 h-2 w-2 rounded-full bg-violet-400"/><span className="animate-bounce"><CoinMark size={34}/></span><span className="absolute right-0 bottom-2 animate-bounce [animation-delay:180ms]"><CoinMark size={20}/></span></div><h3 className="font-black text-emerald-700">Recharge confirmée</h3><p className="mt-1 text-sm text-[#68647C]">+{money(creditedCoins)} coins ajoutés. Ton solde est à jour.</p>{debtRecovered > 0 && <p className="mt-1 text-[11px] text-violet-700">{money(debtRecovered)} coins ont servi à régulariser un remboursement antérieur.</p>}<button onClick={closeSheet} className={`mt-3 w-full rounded-full ${COIN_GRADIENT} py-3 text-sm font-black text-white`}>Retourner au live</button></div> :
            paymentStatus === "refunded" ? <div><h3 className="font-black text-[#514A73]">Paiement remboursé</h3><p className="mt-1 text-xs text-[#77748B]">Les coins encore disponibles ont été retirés. Les coins déjà utilisés sont récupérés sur les prochaines recharges.</p>{coinDebtBalance > 0 && <p className="mt-1 text-xs font-bold text-violet-700">Reste à régulariser : {money(coinDebtBalance)} coins.</p>}</div> :
            paymentStatus === "failed" || paymentStatus === "expired" || paymentStatus === "cancelled" ? <div><h3 className="font-black">Paiement non confirmé</h3><p className="mt-1 text-xs text-[#77748B]">Aucun coin n’a été crédité. Tu peux réessayer.</p><button onClick={() => {setReference(null);setPaymentStatus("");setPaymentOpen(true);}} className={`mt-3 w-full rounded-full ${COIN_GRADIENT} py-3 text-sm font-black text-white`}>Réessayer</button></div> :
            <div className="flex items-center gap-3"><Loader2 className="animate-spin text-violet-600"/><div><h3 className="font-black">En attente de confirmation</h3><p className="text-xs text-[#77748B]">Valide la demande de paiement sur ton téléphone. {paymentCountdown || "Délai maximum : 20 minutes."} Si le paiement est confirmé plus tard, tes coins seront tout de même crédités.</p><button onClick={() => void cancelPayment()} className="mt-2 text-xs font-bold text-violet-700 underline">Annuler la demande</button></div></div>}
          </section>}
        </div>

        <div className="shrink-0 border-t border-[#EAE6F0] bg-white px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
          <div className="mb-2 flex w-full items-center justify-between gap-2 text-[10px] leading-relaxed text-[#77748B]"><span>En appuyant sur « Recharger », tu acceptes la <Link href="/legal/virtual-items" className="font-bold text-violet-700 underline">Politique relative aux articles virtuels</Link>.</span><button type="button" onClick={() => setTermsOpen((v) => !v)} aria-label="Afficher les conditions complètes" className="shrink-0 rounded-full p-1"><ChevronDown size={15} className={termsOpen ? "rotate-180" : ""}/></button></div>
          {termsOpen && <p className="mb-3 max-h-20 overflow-y-auto text-[10px] leading-relaxed text-[#77748B]">Les coins achetés ne sont pas remboursables sauf obligation légale. Ils sont réservés à l’envoi de cadeaux virtuels sur Moshi et ne peuvent pas être échangés contre de l’argent. Les bonus promotionnels et cadeaux offerts expirent selon les durées affichées dans l’offre. Les conditions complètes doivent être validées juridiquement avant publication.</p>}
          <button disabled={(!selected && !customSelected) || loading || submitting || !economy} onClick={() => setPaymentOpen(true)} className={`flex w-full items-center justify-center gap-2 rounded-full ${COIN_GRADIENT} py-3.5 text-sm font-black text-white shadow-lg disabled:opacity-50`}>{submitting ? <Loader2 className="animate-spin"/> : <CoinMark size={20}/>}{netCoinsAfterDebt > 0 ? `Obtenir ${money(netCoinsAfterDebt)} coins` : `Régulariser ${money(Math.min(coinDebtBalance, totalCoins))} coins`} · {money(payablePrice)} FCFA</button>
        </div>
      </section>

      {paymentOpen && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4" onClick={() => !submitting && setPaymentOpen(false)}>
        <div className="w-full max-w-md rounded-t-[28px] bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-2xl sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
          <div className="mb-4 flex items-center justify-between"><div><h3 className="text-lg font-black">Confirmer le paiement</h3><p className="text-xs text-[#77748B]">Paiement Mobile Money · FCFA</p></div><button onClick={() => setPaymentOpen(false)} aria-label="Fermer" className="rounded-full bg-[#F4F1F8] p-2"><X size={18}/></button></div>
          <div className="mb-3 grid grid-cols-2 gap-2">
            {availableOperators.map((code) => <button key={code} onClick={() => setOperator(code)} className={`rounded-xl border p-3 text-sm font-bold ${operator===code?"border-violet-400 bg-violet-50 text-violet-800":"border-gray-200"}`}>{code === "TMONEY_TG" ? "TMoney" : "Moov Money"}</button>)}
          </div>
          <label className="mb-2 block text-xs font-bold text-[#4B4760]">Numéro de téléphone</label>
          <div className="flex items-center gap-2 rounded-xl border border-[#E8E3F0] px-3 py-3"><Smartphone size={17} className="text-violet-600"/><input value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={async () => { if (!phone.trim()) return; try { const response = await fetch("/api/coins/topup/eligibility", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }) }); const result = await response.json(); if (response.ok) { setOfferVisible(Boolean(result.eligible)); setOfferEndsAt(result.eligible && result.offerEndsAt ? Number(result.offerEndsAt) : null); } } catch { setOfferVisible(false); setOfferEndsAt(null); } }} inputMode="tel" type="tel" placeholder="+228 90 00 00 00" className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></div>
          {error && <p className="mt-3 rounded-lg bg-violet-50 p-2 text-xs text-violet-700">{error}</p>}
          <button disabled={submitting || !phone.trim() || (!selected && !customSelected) || !economy || !availableOperators.includes(operator)} onClick={() => void beginPayment()} className={`mt-4 flex w-full items-center justify-center gap-2 rounded-full ${COIN_GRADIENT} py-3.5 text-sm font-black text-white disabled:opacity-50`}>{submitting ? <Loader2 className="animate-spin"/> : <ShieldCheck size={17}/>}Confirmer et payer · {money(payablePrice)} FCFA</button>
        </div>
      </div>}
    </>
  );
}

function GiftIllustration() {
  return <svg width="27" height="27" viewBox="0 0 32 32" aria-hidden="true"><rect x="4" y="13" width="24" height="16" rx="3" fill="#B99AF8"/><path d="M3 10h26v6H3z" fill="#8C5CE8"/><path d="M16 10v19" stroke="#FFF" strokeWidth="2.5"/><path d="M16 10C8 10 7 3 11 3c3 0 5 4 5 7Zm0 0c8 0 9-7 5-7-3 0-5 4-5 7Z" fill="#F5A5D8" stroke="#9D59C6" strokeWidth="1.2"/></svg>;
}
