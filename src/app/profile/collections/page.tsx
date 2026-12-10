"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, Check, FolderHeart, FolderPlus, Pencil, Play, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Collection = { id: string; name: string };
type SavedVideo = {
  id: string;
  caption: string | null;
  view_count: number;
  thumbnail_url: string | null;
  user_id: string;
};

export default function SavedCollectionsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [videos, setVideos] = useState<SavedVideo[]>([]);
  const [selected, setSelected] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError("Connecte-toi pour gérer tes collections.");
      return;
    }

    const [collectionResult, savesResult] = await Promise.all([
      supabase.from("video_collections")
        .select("id,name")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("video_saves")
        .select("video_id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);

    if (collectionResult.error || savesResult.error) {
      console.error("Collections enregistrées:", collectionResult.error || savesResult.error);
      setError("Impossible de charger tes vidéos enregistrées.");
      return;
    }

    setCollections(collectionResult.data || []);
    const ids = (savesResult.data || []).map((item) => item.video_id);
    if (!ids.length) {
      setVideos([]);
      return;
    }

    const { data, error: videosError } = await supabase
      .from("videos")
      .select("id,caption,view_count,thumbnail_url,user_id")
      .in("id", ids)
      .eq("status", "published")
      .is("product_id", null);

    if (videosError) {
      console.error("Chargement des vidéos enregistrées:", videosError);
      setError("Impossible de charger les vidéos enregistrées.");
      return;
    }

    const byId = new Map((data || []).map((video) => [video.id, video as SavedVideo]));
    setVideos(ids.map((id) => byId.get(id)).filter((video): video is SavedVideo => Boolean(video)));
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selected) {
      setMembers([]);
      return;
    }

    let active = true;
    void supabase.from("video_collection_items")
      .select("video_id")
      .eq("collection_id", selected)
      .then(({ data, error: membersError }) => {
        if (membersError) {
          console.error("Chargement du dossier:", membersError);
          if (active) setError("Impossible de charger le contenu de ce dossier.");
          return;
        }
        if (active) setMembers((data || []).map((item) => item.video_id));
      });

    return () => {
      active = false;
    };
  }, [selected, supabase]);

  const visibleVideos = useMemo(
    () => selected ? videos.filter((video) => members.includes(video.id)) : videos,
    [members, selected, videos],
  );

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError("Connecte-toi pour créer un dossier.");
      setBusy(false);
      return;
    }

    const { data, error: createError } = await supabase
      .from("video_collections")
      .insert({ user_id: user.id, name: name.trim() })
      .select("id,name")
      .single();

    if (createError) {
      console.error("Création collection:", createError);
      setError("Impossible de créer ce dossier.");
    } else {
      setCollections((current) => [data, ...current]);
      setSelected(data.id);
      setName("");
      setNotice("Dossier créé.");
    }
    setBusy(false);
  };

  const addToCollection = async (videoId: string, collectionId: string) => {
    if (!collectionId) return;
    setError("");
    setNotice("");
    const alreadyInCollection = collectionId === selected && members.includes(videoId);
    if (alreadyInCollection) return;

    const { error: insertError } = await supabase
      .from("video_collection_items")
      .insert({ collection_id: collectionId, video_id: videoId });

    if (insertError && insertError.code !== "23505") {
      console.error("Ajout vidéo au dossier:", insertError);
      setError("Impossible d’ajouter cette vidéo au dossier.");
      return;
    }

    if (collectionId === selected) {
      setMembers((current) => current.includes(videoId) ? current : [...current, videoId]);
    }
    setNotice("Vidéo ajoutée au dossier.");
  };

  const removeFromCollection = async (videoId: string) => {
    if (!selected) return;
    const { error: deleteError } = await supabase.from("video_collection_items")
      .delete()
      .eq("collection_id", selected)
      .eq("video_id", videoId);

    if (deleteError) {
      console.error("Retrait vidéo du dossier:", deleteError);
      setError("Impossible de retirer cette vidéo du dossier.");
      return;
    }
    setMembers((current) => current.filter((id) => id !== videoId));
    setNotice("Vidéo retirée du dossier. Elle reste dans tes favoris.");
  };

  const renameCollection = async () => {
    const current = collections.find((item) => item.id === selected);
    if (!current) return;
    const nextName = window.prompt("Nouveau nom du dossier", current.name)?.trim();
    if (!nextName || nextName === current.name) return;

    const { data, error: renameError } = await supabase.from("video_collections")
      .update({ name: nextName })
      .eq("id", selected)
      .select("id,name")
      .single();

    if (renameError) {
      console.error("Renommage collection:", renameError);
      setError("Impossible de renommer ce dossier.");
      return;
    }
    setCollections((items) => items.map((item) => item.id === data.id ? data : item));
    setNotice("Dossier renommé.");
  };

  const deleteCollection = async () => {
    const current = collections.find((item) => item.id === selected);
    if (!current || !window.confirm(`Supprimer le dossier « ${current.name} » ? Les vidéos resteront dans tes favoris.`)) return;

    const { error: deleteError } = await supabase.from("video_collections")
      .delete()
      .eq("id", selected);

    if (deleteError) {
      console.error("Suppression collection:", deleteError);
      setError("Impossible de supprimer ce dossier.");
      return;
    }
    setCollections((items) => items.filter((item) => item.id !== selected));
    setSelected("");
    setMembers([]);
    setNotice("Dossier supprimé. Tes favoris sont conservés.");
  };

  return (
    <main className="min-h-[100dvh] bg-moshi-bg px-4 pb-24 pt-[calc(env(safe-area-inset-top)+16px)] text-moshi-text">
      <header className="mb-5 flex items-center gap-3">
        <Link href="/profile/me" aria-label="Retour au profil" className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm">
          <ArrowLeft size={19} />
        </Link>
        <div>
          <p className="text-xs font-bold text-purple-600">MOSHI</p>
          <h1 className="text-xl font-extrabold">Collections</h1>
        </div>
      </header>

      <section className="rounded-2xl border border-white/70 bg-white/90 p-4 shadow-sm">
        <h2 className="mb-3 flex items-center gap-2 font-bold">
          <FolderPlus size={18} className="text-purple-600" /> Créer un dossier
        </h2>
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void create(); }}
            maxLength={60}
            placeholder="Nom du dossier"
            aria-label="Nom du nouveau dossier"
            className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void create()}
            disabled={busy || !name.trim()}
            className="rounded-xl bg-gradient-to-r from-violet-600 via-pink-500 to-sky-500 px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? "..." : "Créer"}
          </button>
        </div>
      </section>

      <section className="mt-5">
        <h2 className="mb-3 font-extrabold">Mes dossiers</h2>
        <div className="flex gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setSelected("")}
            className={!selected ? "shrink-0 rounded-full bg-gray-900 px-4 py-2 text-xs font-bold text-white" : "shrink-0 rounded-full bg-white px-4 py-2 text-xs font-semibold"}
          >
            Toutes les vidéos
          </button>
          {collections.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setSelected(item.id)}
              className={selected === item.id ? "shrink-0 rounded-full bg-gray-900 px-4 py-2 text-xs font-bold text-white" : "shrink-0 rounded-full bg-white px-4 py-2 text-xs font-semibold"}
            >
              {item.name}
            </button>
          ))}
        </div>
        {selected && (
          <div className="mb-2 flex items-center gap-2">
            <button type="button" onClick={() => void renameCollection()} className="flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-semibold text-gray-700">
              <Pencil size={13} /> Renommer
            </button>
            <button type="button" onClick={() => void deleteCollection()} className="flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-semibold text-red-600">
              <Trash2 size={13} /> Supprimer
            </button>
          </div>
        )}
      </section>

      <section className="mt-4">
        <h2 className="mb-3 font-extrabold">{selected ? "Vidéos de ce dossier" : "Toutes mes vidéos enregistrées"}</h2>
        {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-xs text-red-600">{error}</p>}
        {notice && <p role="status" className="mb-3 rounded-xl bg-purple-50 p-3 text-xs font-medium text-purple-700">{notice}</p>}

        {visibleVideos.length === 0 ? (
          <div className="rounded-2xl bg-white p-5 text-center">
            <FolderHeart className="mx-auto mb-2 h-7 w-7 text-purple-400" />
            <p className="text-sm text-gray-500">
              {selected ? "Ce dossier est vide. Ajoute-y une vidéo depuis « Toutes les vidéos »." : "Aucune vidéo enregistrée pour le moment."}
            </p>
          </div>
        ) : (
          visibleVideos.map((video) => (
            <article key={video.id} className="mb-2 flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
              <Link href={`/videos/${video.id}?source=collections`} aria-label="Lire cette vidéo" className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-gray-900">
                {video.thumbnail_url ? (
                  <img
                    src={video.thumbnail_url.startsWith(`thumbnails/${video.user_id}/`) ? `/api/videos/${encodeURIComponent(video.id)}?thumbnail=1` : video.thumbnail_url}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-white"><Play size={18} /></span>
                )}
              </Link>
              <Link href={`/videos/${video.id}?source=collections`} className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{video.caption || "Vidéo Moshi"}</p>
                <p className="text-[10px] text-gray-400">{Number(video.view_count || 0).toLocaleString("fr-FR")} vues</p>
              </Link>
              {selected ? (
                <button
                  type="button"
                  onClick={() => void removeFromCollection(video.id)}
                  aria-label="Retirer du dossier"
                  className="rounded-full bg-purple-50 p-2 text-purple-700"
                >
                  <Check size={17} />
                </button>
              ) : collections.length > 0 ? (
                <select
                  aria-label="Ajouter à un dossier"
                  value=""
                  onChange={(event) => { const collectionId = event.target.value; if (collectionId) void addToCollection(video.id, collectionId); }}
                  className="max-w-28 rounded-lg border border-gray-200 bg-white p-2 text-[10px]"
                >
                  <option value="" disabled>Dossier…</option>
                  {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                </select>
              ) : null}
            </article>
          ))
        )}
      </section>

      <div className="mt-4 flex items-center gap-2 text-[11px] text-gray-500">
        <Bookmark size={13} /> Retirer une vidéo d’un dossier ne la supprime pas de tes favoris.
      </div>
    </main>
  );
}
