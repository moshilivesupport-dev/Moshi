import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LiveSettings = Record<string, unknown> & {
  recordingEgressId?: string;
  recordingKey?: string;
  recordingStatus?: string;
};

function getRecordingConfig() {
  const accessKey = process.env.R2_S3_ACCESS_KEY_ID;
  const secret = process.env.R2_S3_SECRET_ACCESS_KEY;
  const endpoint = process.env.R2_S3_ENDPOINT;
  const bucket = process.env.R2_S3_BUCKET || "moshi";
  const livekitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;

  if (!accessKey || !secret || !endpoint || !livekitUrl || !apiKey || !apiSecret) {
    return null;
  }

  const host = livekitUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/\/$/, "");

  return {
    accessKey,
    secret,
    endpoint,
    bucket,
    host,
    apiKey,
    apiSecret,
    region: process.env.R2_S3_REGION || "auto",
  };
}

async function callEgress(
  host: string,
  apiKey: string,
  apiSecret: string,
  method: "StartRoomCompositeEgress" | "StopEgress",
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const token = new AccessToken(apiKey, apiSecret, {
    identity: "moshi-recording-service",
    ttl: "5m",
  });
  token.addGrant({ roomRecord: true });
  const jwt = await token.toJwt();

  const response = await fetch(`${host}/twirp/livekit.Egress/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const result = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || !result) {
    const message = typeof result?.message === "string" ? result.message : `LiveKit Egress HTTP ${response.status}`;
    throw new Error(message);
  }
  return result;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as {
      action?: string;
      liveId?: string;
    } | null;
    const action = body?.action;
    const liveId = typeof body?.liveId === "string" ? body.liveId.trim() : "";

    if (!liveId || !/^[a-f0-9-]{36}$/i.test(liveId) || !["start", "stop"].includes(action || "")) {
      return NextResponse.json({ error: "Paramètres d'enregistrement invalides." }, { status: 400 });
    }

    const access = await getLiveAccess(liveId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    if (!access.isHost) {
      return NextResponse.json({ error: "Seul l'hôte peut gérer l'enregistrement de ce live." }, { status: 403 });
    }

    const { data: live, error: liveError } = await access.admin
      .from("lives")
      .select("id,host_id,status,settings")
      .eq("id", liveId)
      .maybeSingle();

    if (liveError || !live) {
      return NextResponse.json({ error: "Live introuvable." }, { status: liveError ? 500 : 404 });
    }

    const settings: LiveSettings = live.settings && typeof live.settings === "object"
      ? { ...(live.settings as LiveSettings) }
      : {};
    const config = getRecordingConfig();

    if (action === "start") {
      if (live.status !== "live") {
        return NextResponse.json({ error: "Ce live n'est plus actif." }, { status: 409 });
      }
      if (!config) {
        return NextResponse.json({
          recording: false,
          configured: false,
          reason: "r2_s3_credentials_missing",
          message: "L'enregistrement sera activé après configuration des identifiants S3 de R2 dans les secrets Cloudflare.",
        });
      }
      if (settings.recordingEgressId && settings.recordingStatus === "recording") {
        return NextResponse.json({
          recording: true,
          alreadyStarted: true,
          egressId: settings.recordingEgressId,
          key: settings.recordingKey || null,
        });
      }

      const roomName = `live-${liveId}`;
      const key = `live-replays/${live.host_id}/${liveId}.mp4`;
      const info = await callEgress(config.host, config.apiKey, config.apiSecret, "StartRoomCompositeEgress", {
        roomName,
        file: {
          fileType: "MP4",
          filepath: key,
          s3: {
            accessKey: config.accessKey,
            secret: config.secret,
            endpoint: config.endpoint,
            region: config.region,
            bucket: config.bucket,
            forcePathStyle: true,
          },
        },
        preset: "PORTRAIT_H264_1080P_30",
      });
      const egressId = typeof info.egressId === "string" ? info.egressId : "";
      if (!egressId) throw new Error("LiveKit n'a pas retourné l'identifiant de l'enregistrement.");

      settings.recordingEgressId = egressId;
      settings.recordingKey = key;
      settings.recordingUrl = `/api/media?key=${encodeURIComponent(key)}`;
      settings.recordingStatus = "recording";
      settings.recordingStartedAt = new Date().toISOString();

      const { error: saveError } = await access.admin.from("lives").update({ settings }).eq("id", liveId);
      if (saveError) {
        await callEgress(config.host, config.apiKey, config.apiSecret, "StopEgress", { egressId }).catch(() => undefined);
        throw new Error("Le direct a démarré, mais l'identifiant d'enregistrement n'a pas pu être sauvegardé.");
      }

      return NextResponse.json({ recording: true, configured: true, egressId, key });
    }

    const egressId = settings.recordingEgressId;
    if (!egressId || settings.recordingStatus !== "recording") {
      return NextResponse.json({ recording: false, stopped: true, message: "Aucun enregistrement actif." });
    }
    if (!config) {
      return NextResponse.json({ error: "Les identifiants R2 nécessaires pour terminer proprement l'enregistrement sont absents." }, { status: 503 });
    }

    const info = await callEgress(config.host, config.apiKey, config.apiSecret, "StopEgress", {
      egressId,
    });
    settings.recordingStatus = "stop_requested";
    settings.recordingUrl = settings.recordingKey
      ? `/api/media?key=${encodeURIComponent(settings.recordingKey)}`
      : null;
    settings.recordingStoppedAt = new Date().toISOString();
    settings.recordingFinalStatus = info.status ?? null;

    const { error: saveError } = await access.admin.from("lives").update({ settings }).eq("id", liveId);
    if (saveError) throw new Error("L'enregistrement a été arrêté, mais son état n'a pas pu être sauvegardé.");

    return NextResponse.json({
      recording: false,
      stopped: true,
      egressId,
      key: settings.recordingKey || null,
      status: info.status,
    });
  } catch (error) {
    console.error("Live recording R2:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Impossible de gérer l'enregistrement du live.",
    }, { status: 500 });
  }
}
