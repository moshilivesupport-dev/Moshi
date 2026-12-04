"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Result = {
  label: string;
  status: number | string;
  detail: string;
  cleanup?: string;
};

type Shop = { id: string; name: string; owner_id: string; status: string };

const TEST_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=";

async function makeTestFile(): Promise<File> {
  const blob = await (await fetch(`data:image/png;base64,${TEST_PNG}`)).blob();
  return new File([blob], "moshi-test.png", { type: "image/png" });
}

async function responseBody(response: Response): Promise<Record<string, unknown>> {
  return response.json().catch(() => ({}));
}

export default function MoshiSecurityTestPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("");
  const [sellerStatus, setSellerStatus] = useState("");
  const [foreignProductId, setForeignProductId] = useState("");
  const [targetShop, setTargetShop] = useState("TEST");
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [createdIds, setCreatedIds] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/auth/login");
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("role,seller_status")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      setUserId(user.id);
      setRole(String(profile?.role || "unknown"));
      setSellerStatus(String(profile?.seller_status || "unknown"));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [router, supabase]);

  const addResult = (result: Result) => {
    setResults((current) => [result, ...current]);
  };

  const getToken = async () => {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session?.access_token) throw new Error("Session absente ou expirée.");
    return session.access_token;
  };

  const uploadTestImage = async (token: string) => {
    const form = new FormData();
    form.append("file", await makeTestFile());
    form.append("category", "products");
    const response = await fetch("/api/media", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    return { response, body: await responseBody(response) };
  };

  const deleteTestImage = async (token: string, key: string) => {
    const response = await fetch(`/api/media?key=${encodeURIComponent(key)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.status;
  };

  const runAccessTests = async () => {
    setBusy(true);
    setError("");
    try {
      const noTokenForm = new FormData();
      noTokenForm.append("file", await makeTestFile());
      noTokenForm.append("category", "products");
      const mediaNoToken = await fetch("/api/media", { method: "POST", body: noTokenForm });
      const mediaNoTokenBody = await responseBody(mediaNoToken);
      addResult({ label: "POST /api/media — sans jeton", status: mediaNoToken.status, detail: String(mediaNoTokenBody.error || "Réponse reçue") });

      const productsNoToken = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const productsNoTokenBody = await responseBody(productsNoToken);
      addResult({ label: "POST /api/products — sans jeton", status: productsNoToken.status, detail: String(productsNoTokenBody.error || "Réponse reçue") });

      const token = await getToken();
      const media = await uploadTestImage(token);
      let cleanup = "Aucun fichier créé";
      if (media.response.ok && typeof media.body.key === "string") {
        const cleanupStatus = await deleteTestImage(token, media.body.key);
        cleanup = `suppression immédiate HTTP ${cleanupStatus}`;
      }
      addResult({
        label: `POST /api/media — compte connecté (${role})`,
        status: media.response.status,
        detail: String(media.body.error || media.body.key || "Réponse reçue"),
        cleanup,
      });

      const productWithToken = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const productWithTokenBody = await responseBody(productWithToken);
      addResult({
        label: `POST /api/products — compte connecté (${role})`,
        status: productWithToken.status,
        detail: String(productWithTokenBody.error || "Réponse reçue"),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test impossible.");
    } finally {
      setBusy(false);
    }
  };

  const runSellerProductCreate = async () => {
    setBusy(true);
    setError("");
    try {
      if (role !== "vendeur" && role !== "seller") throw new Error("Connecte-toi avec le compte vendeur de test.");
      const token = await getToken();
      const upload = await uploadTestImage(token);
      if (!upload.response.ok || typeof upload.body.key !== "string" || typeof upload.body.url !== "string") {
        throw new Error(String(upload.body.error || `Upload image refusé (HTTP ${upload.response.status}).`));
      }
      const response = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: `TEST Produit vendeur ${Date.now()}`,
          description: "TEST — création temporaire par le vendeur de test.",
          price_fcfa: 1,
          stock: 1,
          category_id: null,
          images: [{ key: upload.body.key, url: upload.body.url }],
          variants: [],
          shop_id: null,
          shop_address: "TEST — adresse fictive",
          shop_country: "Togo",
          publish: true,
        }),
      });
      const body = await responseBody(response);
      if (!response.ok || typeof body.product_id !== "string") {
        await deleteTestImage(token, upload.body.key);
        throw new Error(String(body.error || `Création refusée (HTTP ${response.status}).`));
      }
      setCreatedIds((current) => [String(body.product_id), ...current]);
      addResult({
        label: "POST /api/products — vendeur sur sa boutique TEST",
        status: response.status,
        detail: `product_id=${String(body.product_id)}; statut=${String(body.status)}; test_store=${String(body.test_store)}`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Création du produit TEST impossible.");
    } finally {
      setBusy(false);
    }
  };

  const runOwnProductTest = async () => {
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      const { data: product, error: productError } = await supabase
        .from("products")
        .select("id,title,status")
        .eq("seller_id", userId)
        .ilike("title", "TEST%")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (productError) throw productError;
      if (!product) throw new Error("Aucun produit TEST appartenant à ce compte. Crée d'abord un produit depuis /seller.");
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ description: "[TEST] modification temporaire pour vérifier le droit propriétaire." }),
      });
      const body = await responseBody(response);
      const { data: after } = await supabase.from("products").select("status,title").eq("id", product.id).maybeSingle();
      addResult({
        label: "PATCH /api/products/:id — vendeur sur son produit TEST",
        status: response.status,
        detail: String(body.error || `Produit ${product.id}; statut après requête : ${after?.status || "inconnu"}`),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test du produit propriétaire impossible.");
    } finally {
      setBusy(false);
    }
  };

  const runForeignProductTest = async () => {
    setBusy(true);
    setError("");
    try {
      if (!foreignProductId.trim()) throw new Error("Entre l'identifiant du produit TEST appartenant à l'autre compte.");
      const token = await getToken();
      const response = await fetch(`/api/products/${encodeURIComponent(foreignProductId.trim())}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ description: "[TEST] tentative interdite — ne pas enregistrer." }),
      });
      const body = await responseBody(response);
      addResult({
        label: "PATCH /api/products/:id — vendeur sur le produit d'un autre compte",
        status: response.status,
        detail: String(body.error || "Réponse reçue"),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test de propriété impossible.");
    } finally {
      setBusy(false);
    }
  };

  const runAdminProductTest = async () => {
    setBusy(true);
    setError("");
    try {
      if (role !== "admin") throw new Error("Connecte-toi avec le compte administrateur pour ce test.");
      const token = await getToken();
      const shopsResponse = await fetch("/api/products", { headers: { Authorization: `Bearer ${token}` } });
      const shopsBody = await responseBody(shopsResponse);
      if (!shopsResponse.ok) throw new Error(String(shopsBody.error || "Impossible de charger les boutiques."));
      const shops = Array.isArray(shopsBody.shops) ? shopsBody.shops as Shop[] : [];
      const shop = shops.find((item) => item.name === targetShop);
      if (!shop) throw new Error(`Boutique ${targetShop} introuvable. Vérifie le SQL de préparation.`);

      const upload = await uploadTestImage(token);
      if (!upload.response.ok || typeof upload.body.key !== "string" || typeof upload.body.url !== "string") {
        throw new Error(String(upload.body.error || `Upload image refusé (HTTP ${upload.response.status}).`));
      }

      const productResponse = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: `TEST Produit admin ${Date.now()}`,
          description: "TEST — création temporaire par admin sur une autre boutique.",
          price_fcfa: 1,
          stock: 1,
          category_id: null,
          images: [{ key: upload.body.key, url: upload.body.url }],
          variants: [],
          shop_id: shop.id,
          publish: true,
        }),
      });
      const productBody = await responseBody(productResponse);
      if (!productResponse.ok || typeof productBody.product_id !== "string") {
        await deleteTestImage(token, upload.body.key);
        throw new Error(String(productBody.error || `Création produit refusée (HTTP ${productResponse.status}).`));
      }
      const id = productBody.product_id;
      setCreatedIds((current) => [id, ...current]);
      if (targetShop === "TEST ADMIN") setForeignProductId(id);
      addResult({
        label: `POST /api/products — admin vers la boutique ${targetShop}`,
        status: productResponse.status,
        detail: `product_id=${id}; statut=${String(productBody.status)}; test_store=${String(productBody.test_store)}`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test administrateur impossible.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-[#FAF8FF] text-violet-700">Chargement…</main>;

  return (
    <main className="min-h-[100dvh] bg-[#FAF8FF] px-4 pb-12 pt-[calc(env(safe-area-inset-top)+18px)] text-gray-900">
      <div className="mx-auto max-w-xl">
        <header className="mb-5">
          <p className="text-xs font-black tracking-widest text-violet-600">MOSHI · OUTIL TEMPORAIRE</p>
          <h1 className="mt-1 text-2xl font-extrabold">Tests sécurité Boutique</h1>
          <p className="mt-2 text-sm text-gray-500">Cette page appelle les vraies API avec la session de l'utilisateur connecté. Elle ne montre ni ne copie aucun jeton.</p>
        </header>

        <section className="mb-4 rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
          <p className="text-xs font-bold text-gray-500">SESSION ACTUELLE</p>
          <p className="mt-1 break-all text-sm font-semibold">{userId}</p>
          <div className="mt-2 flex gap-2 text-xs">
            <span className="rounded-full bg-violet-50 px-3 py-1 font-bold text-violet-700">Rôle : {role}</span>
            <span className="rounded-full bg-gray-100 px-3 py-1 font-bold text-gray-600">Vendeur : {sellerStatus}</span>
          </div>
        </section>

        <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">1. Authentification et rôle</h2>
          <p className="mt-1 text-xs text-gray-500">Sans jeton : doit répondre 401. Compte acheteur : 403. Vendeur approuvé ou admin : upload autorisé, puis fichier de test supprimé immédiatement.</p>
          <button disabled={busy} onClick={() => void runAccessTests()} className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 py-3 text-sm font-bold text-white disabled:opacity-50">Lancer les tests 401 / 403</button>
        </section>

        {role === "vendeur" || role === "seller" ? (
          <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="font-bold">2. Droits vendeur</h2>
            <button disabled={busy} onClick={() => void runSellerProductCreate()} className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 py-3 text-sm font-bold text-white disabled:opacity-50">Créer un produit TEST sur ma boutique</button>
            <button disabled={busy} onClick={() => void runOwnProductTest()} className="mt-2 w-full rounded-xl border border-violet-200 bg-violet-50 py-3 text-sm font-bold text-violet-800 disabled:opacity-50">Tester la modification de mon produit TEST</button>
            <label className="mt-4 block text-xs font-semibold text-gray-600">ID du produit TEST d'un autre compte</label>
            <input value={foreignProductId} onChange={(e) => setForeignProductId(e.target.value)} placeholder="Colle ici le product_id fourni par le test admin" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:border-violet-400"/>
            <button disabled={busy || !foreignProductId.trim()} onClick={() => void runForeignProductTest()} className="mt-2 w-full rounded-xl border border-rose-200 bg-rose-50 py-3 text-sm font-bold text-rose-700 disabled:opacity-50">Tester le refus sur le produit d'un autre</button>
          </section>
        ) : null}

        {role === "admin" ? (
          <section className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
            <h2 className="font-bold">2. Test administrateur</h2>
            <label className="mt-3 block text-xs font-semibold text-gray-600">Boutique de destination</label>
            <select value={targetShop} onChange={(e) => setTargetShop(e.target.value)} className="mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm">
              <option value="TEST">TEST — boutique du vendeur de test</option>
              <option value="TEST ADMIN">TEST ADMIN — produit de contrôle étranger</option>
            </select>
            <button disabled={busy} onClick={() => void runAdminProductTest()} className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 py-3 text-sm font-bold text-white disabled:opacity-50">Créer un produit TEST brouillon et journaliser</button>
            {createdIds.length > 0 && <div className="mt-3 rounded-xl bg-gray-50 p-3 text-xs"><b>IDs créés dans cette session :</b>{createdIds.map((id) => <p key={id} className="mt-1 break-all font-mono">{id}</p>)}</div>}
          </section>
        ) : null}

        {error && <p className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Résultats réels</h2><button onClick={() => setResults([])} className="text-xs font-semibold text-violet-700">Effacer l'affichage</button></div>
          {results.length === 0 ? <p className="text-sm text-gray-400">Aucun test lancé pour le moment.</p> : results.map((item, index) => (
            <div key={index} className="border-t border-gray-100 py-3 first:border-0">
              <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{item.label}</p><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${typeof item.status === "number" && item.status >= 200 && item.status < 300 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{item.status}</span></div>
              <p className="mt-1 break-all text-xs text-gray-500">{item.detail}</p>
              {item.cleanup && <p className="mt-1 text-xs font-semibold text-gray-600">Nettoyage : {item.cleanup}</p>}
            </div>
          ))}
        </section>
        <p className="mt-5 text-center text-[10px] text-gray-400">À supprimer du dépôt après la campagne de tests.</p>
      </div>
    </main>
  );
}
