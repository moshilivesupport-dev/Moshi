"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mail, Phone, ShieldCheck, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function ContactSettingsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [pendingPhone, setPendingPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const [resendingPhone, setResendingPhone] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !data.user) {
        router.replace("/auth/login");
        return;
      }
      setEmail(data.user.email ?? "");
      setPendingEmail(data.user.new_email ?? "");
      setPhone(data.user.phone ?? "");
      setEmailVerified(Boolean(data.user.email_confirmed_at));
      setPhoneVerified(Boolean(data.user.phone_confirmed_at));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [router, supabase]);

  async function refreshContact() {
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!data.user) throw new Error("Session expirée. Reconnecte-toi.");
    setEmail(data.user.email ?? "");
    setPendingEmail(data.user.new_email ?? "");
    setPhone(data.user.phone ?? "");
    setEmailVerified(Boolean(data.user.email_confirmed_at));
    setPhoneVerified(Boolean(data.user.phone_confirmed_at));
  }

  async function requestEmailChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const normalized = newEmail.trim().toLowerCase();
    if (!normalized || normalized === email.toLowerCase()) {
      setError("Saisis une nouvelle adresse e-mail.");
      return;
    }
    setSavingEmail(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ email: normalized });
      if (updateError) throw updateError;
      setPendingEmail(normalized);
      setSuccess("Le processus de confirmation a été lancé. Selon le réglage Secure email change de Supabase, une confirmation peut être requise sur l’adresse actuelle et la nouvelle. L’adresse actuelle reste active jusque-là.");
      setNewEmail("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de modifier l’adresse e-mail.");
    } finally {
      setSavingEmail(false);
    }
  }

  async function requestPhoneChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const normalized = newPhone.trim().replace(/[\s().-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
      setError("Utilise le format international, par exemple +228XXXXXXXX.");
      return;
    }
    setSavingPhone(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ phone: normalized });
      if (updateError) throw updateError;
      setPendingPhone(normalized);
      setPhoneCode("");
      setSuccess("Un code de vérification a été envoyé par SMS. Saisis-le pour confirmer ce numéro.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d’envoyer le code SMS. Vérifie la configuration SMS du compte.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function resendPhoneCode() {
    if (!pendingPhone) return;
    setError("");
    setSuccess("");
    setResendingPhone(true);
    try {
      const { error: resendError } = await supabase.auth.resend({ type: "phone_change", phone: pendingPhone });
      if (resendError) throw resendError;
      setSuccess("Un nouveau code SMS a été envoyé.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible de renvoyer le code SMS.");
    } finally {
      setResendingPhone(false);
    }
  }

  async function verifyPhone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!pendingPhone || !/^\d{6}$/.test(phoneCode.trim())) {
      setError("Saisis le code reçu par SMS.");
      return;
    }
    setVerifyingPhone(true);
    try {
      const { error: verifyError } = await supabase.auth.verifyOtp({
        phone: pendingPhone,
        token: phoneCode.trim(),
        type: "phone_change",
      });
      if (verifyError) throw verifyError;
      await refreshContact();
      setPendingPhone("");
      setPhoneCode("");
      setNewPhone("");
      setSuccess("Numéro de téléphone vérifié et enregistré.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Code invalide ou expiré.");
    } finally {
      setVerifyingPhone(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-moshi-bg pb-[calc(120px+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-purple-100 bg-white/95 px-4 py-3 backdrop-blur">
        <Link href="/settings" aria-label="Retour aux paramètres" className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50">
          <ArrowLeft className="h-5 w-5 text-gray-800" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-extrabold text-gray-900">Téléphone et e-mail</h1>
          <p className="text-[11px] text-gray-500">Coordonnées liées à ton authentification Moshi</p>
        </div>
        <ShieldCheck className="h-6 w-6 text-moshi-purple" />
      </header>

      <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
        {error && <div role="alert" className="flex gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="h-5 w-5 shrink-0" />{error}</div>}
        {success && <div role="status" className="flex gap-2 rounded-xl border border-green-100 bg-green-50 p-3 text-sm text-green-700"><CheckCircle2 className="h-5 w-5 shrink-0" />{success}</div>}
        {loading ? <div className="rounded-2xl bg-white p-6 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-moshi-purple" /></div> : <>
          <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-3"><span className="rounded-xl bg-pink-50 p-3 text-pink-600"><Mail className="h-5 w-5" /></span><div><h2 className="font-bold text-gray-900">Adresse e-mail</h2><p className="text-xs text-gray-500">Utilisée pour te connecter et récupérer ton compte</p></div></div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-3"><span className="min-w-0 break-all text-sm text-gray-700">{email || "Aucune adresse e-mail"}</span><span className={emailVerified ? "shrink-0 text-xs font-bold text-emerald-600" : "shrink-0 text-xs font-bold text-amber-600"}>{emailVerified ? "Vérifiée" : "Non vérifiée"}</span></div>
            {pendingEmail && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">Confirmation en attente pour {pendingEmail}. Vérifie ta boîte e-mail et, si nécessaire, confirme aussi l’adresse actuelle. Ton adresse de connexion ne change pas avant la validation.</p>}
            <form onSubmit={requestEmailChange} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-gray-600" htmlFor="new-email">Nouvelle adresse e-mail</label>
              <input id="new-email" type="email" autoComplete="email" required value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="nom@exemple.com" className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-moshi-purple" />
              <button disabled={savingEmail} className="flex w-full items-center justify-center gap-2 rounded-xl moshi-gradient px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{savingEmail && <Loader2 className="h-4 w-4 animate-spin" />}Envoyer le lien de confirmation</button>
            </form>
          </section>

          <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Phone className="h-5 w-5" /></span><div><h2 className="font-bold text-gray-900">Téléphone</h2><p className="text-xs text-gray-500">Vérification par code SMS · format international</p></div></div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-3"><span className="min-w-0 break-all text-sm text-gray-700">{phone || "Aucun numéro associé"}</span><span className={phoneVerified ? "shrink-0 text-xs font-bold text-emerald-600" : "shrink-0 text-xs font-bold text-amber-600"}>{phoneVerified ? "Vérifié" : "Non vérifié"}</span></div>
            <form onSubmit={requestPhoneChange} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-gray-600" htmlFor="new-phone">Nouveau numéro</label>
              <input id="new-phone" type="tel" inputMode="tel" autoComplete="tel" required value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="+228XXXXXXXX" className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-moshi-purple" />
              <button disabled={savingPhone} className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-200 px-4 py-3 text-sm font-bold text-moshi-purple disabled:opacity-50">{savingPhone && <Loader2 className="h-4 w-4 animate-spin" />}Envoyer le code SMS</button>
            </form>
            {pendingPhone && <form onSubmit={verifyPhone} className="mt-4 space-y-3 rounded-xl bg-purple-50 p-3">
              <label htmlFor="phone-code" className="block text-xs font-semibold text-purple-900">Code reçu sur {pendingPhone}</label>
              <input id="phone-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={phoneCode} onChange={e => setPhoneCode(e.target.value.replace(/\D/g, ""))} placeholder="Code SMS" className="w-full rounded-xl border border-purple-200 bg-white px-3 py-3 text-center text-lg tracking-[0.3em]" />
              <button disabled={verifyingPhone || phoneCode.length !== 6} className="flex w-full items-center justify-center gap-2 rounded-xl moshi-gradient px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{verifyingPhone && <Loader2 className="h-4 w-4 animate-spin" />}Vérifier le numéro</button>
              <button type="button" onClick={() => void resendPhoneCode()} disabled={resendingPhone} className="w-full rounded-xl border border-purple-200 px-4 py-3 text-xs font-bold text-moshi-purple disabled:opacity-50">{resendingPhone ? "Envoi du code…" : "Renvoyer le code SMS"}</button>
            </form>}
          </section>
        </>}
        <p className="px-1 text-[11px] leading-5 text-gray-500">Les modifications sont confirmées par les services d’authentification Supabase. L’envoi de SMS dépend de la configuration d’un fournisseur SMS dans ton projet.</p>
      </div>
    </main>
  );
}
