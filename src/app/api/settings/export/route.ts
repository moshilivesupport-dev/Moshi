import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipSingleFile(filename: string, content: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const name = encoder.encode(filename);
  const crc = crc32(content);
  const local = new Uint8Array(30 + name.length + content.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true);
  lv.setUint16(6, 0, true); lv.setUint16(8, 0, true);
  lv.setUint32(14, crc, true); lv.setUint32(18, content.length, true);
  lv.setUint32(22, content.length, true); lv.setUint16(26, name.length, true);
  local.set(name, 30); local.set(content, 30 + name.length);

  const central = new Uint8Array(46 + name.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true); cv.setUint16(8, 0, true);
  cv.setUint16(10, 0, true); cv.setUint32(16, crc, true);
  cv.setUint32(20, content.length, true); cv.setUint32(24, content.length, true);
  cv.setUint16(28, name.length, true); cv.setUint32(42, 0, true);
  central.set(name, 46);

  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true); ev.setUint32(12, central.length, true);
  ev.setUint32(16, local.length, true);

  const result = new Uint8Array(local.length + central.length + end.length);
  result.set(local, 0); result.set(central, local.length);
  result.set(end, local.length + central.length);
  return result;
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.email) return jsonError("Authentification requise.", 401);

    const body = await request.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    const categories = Array.isArray(body?.categories) ? body.categories : [];
    const format = body?.format;

    if (!password) return jsonError("Mot de passe requis.", 400);
    if (!["zip", "json"].includes(format)) return jsonError("Format invalide.", 400);

    const allowed = ["profile", "posts", "orders", "gifts", "messages"];
    if (!categories.length || categories.some((value: unknown) => typeof value !== "string" || !allowed.includes(value))) {
      return jsonError("Choisis au moins une catégorie valide.", 400);
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password,
    });
    if (verifyError) return jsonError("Mot de passe incorrect.", 401);

    const { data, error } = await supabase.rpc("request_user_data_export", {
      p_categories: categories,
      p_format: format,
    });
    if (error) return jsonError(error.message || "Impossible de créer la demande.", 409);

    const row = Array.isArray(data) ? data[0] : data;
    return NextResponse.json({ success: true, request: row }, { status: 201 });
  } catch (error) {
    console.error("POST user data export:", error);
    return jsonError("Erreur pendant la demande d’archive.", 500);
  }
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return jsonError("Authentification requise.", 401);

    const id = new URL(request.url).searchParams.get("id");
    if (!id) return jsonError("Demande introuvable.", 400);

    const { data: exportRequest, error: requestError } = await supabase
      .from("user_data_export_requests")
      .select("id,user_id,categories,format,status,expires_at")
      .eq("id", id).eq("user_id", user.id).maybeSingle();

    if (requestError || !exportRequest) return jsonError("Demande introuvable.", 404);
    if (new Date(exportRequest.expires_at).getTime() <= Date.now()) {
      await supabase.from("user_data_export_requests").update({ status: "expired" }).eq("id", id).eq("user_id", user.id);
      return jsonError("Le lien de téléchargement a expiré.", 410);
    }
    if (exportRequest.status !== "ready") return jsonError("Archive pas encore prête.", 409);

    const payload: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      accountId: user.id,
      categories: {},
    };
    const categories = exportRequest.categories as string[];
    const output = payload.categories as Record<string, unknown>;

    if (categories.includes("profile")) {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (error) throw error;
      const { data: preferences, error: settingsError } = await supabase
        .from("user_settings").select("settings,updated_at").eq("user_id", user.id).maybeSingle();
      if (settingsError) throw settingsError;
      output.profile = { profile: data, preferences: preferences?.settings || {} };
    }
    if (categories.includes("posts")) {
      const [videos, shortVideos, stories, products] = await Promise.all([
        supabase.from("videos").select("*").eq("user_id", user.id),
        supabase.from("short_videos").select("*").eq("user_id", user.id),
        supabase.from("stories").select("*").eq("user_id", user.id),
        supabase.from("products").select("*").eq("seller_id", user.id),
      ]);
      for (const result of [videos, shortVideos, stories, products]) if (result.error) throw result.error;
      output.posts = { videos: videos.data || [], shortVideos: shortVideos.data || [], stories: stories.data || [], products: products.data || [] };
    }
    if (categories.includes("orders")) {
      const { data, error } = await supabase.from("orders").select("*")
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order("created_at", { ascending: false });
      if (error) throw error;
      output.orders = data || [];
    }
    if (categories.includes("gifts")) {
      const { data, error } = await supabase.from("live_gifts").select("*")
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`).order("created_at", { ascending: false });
      if (error) throw error;
      output.gifts = data || [];
    }
    if (categories.includes("messages")) {
      const { data: memberships, error: memberError } = await supabase.from("conversation_members")
        .select("conversation_id").eq("user_id", user.id);
      if (memberError) throw memberError;
      const conversationIds = (memberships || []).map((item) => item.conversation_id);
      let messages: unknown[] = [];
      if (conversationIds.length) {
        const { data, error } = await supabase.from("messages").select("*")
          .in("conversation_id", conversationIds).order("created_at", { ascending: true });
        if (error) throw error;
        messages = data || [];
      }
      const { data: liveComments, error: liveCommentsError } = await supabase
        .from("live_messages").select("id,live_id,user_id,content,created_at")
        .eq("user_id", user.id).order("created_at", { ascending: true });
      if (liveCommentsError) throw liveCommentsError;
      output.messages = { conversations: messages, liveComments: liveComments || [] };
    }

    const json = new TextEncoder().encode(JSON.stringify(payload, null, 2));
    await supabase.from("user_data_export_requests")
      .update({ completed_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id);

    const date = new Date().toISOString().slice(0, 10);
    if (exportRequest.format === "zip") {
      const zip = zipSingleFile("moshi-export.json", json);
      return new Response(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer, {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="moshi-donnees-${date}.zip"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    return new Response(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="moshi-donnees-${date}.json"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("GET user data export:", error);
    return jsonError("Impossible de préparer le téléchargement. Réessaie.", 500);
  }
}
