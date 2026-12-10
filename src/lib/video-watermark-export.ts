"use client";

function safeFilePart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^@/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export async function exportVideoWithMoshiWatermark(videoUrl: string, creatorUsername: string) {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("Ce navigateur ne prend pas en charge l’export vidéo filigrané. Essaie avec une version récente de Safari ou Chrome.");
  }

  const response = await fetch(videoUrl, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) {
    if (response.status === 403) throw new Error("Le créateur n'autorise pas le téléchargement de cette vidéo.");
    throw new Error("Impossible de récupérer cette vidéo.");
  }

  const sourceBlob = await response.blob();
  if (!sourceBlob.size) throw new Error("Le fichier vidéo reçu est vide.");
  const sourceUrl = URL.createObjectURL(sourceBlob);
  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;

  let stream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let animationFrame = 0;
  let recorder: MediaRecorder | null = null;
  let resultUrl: string | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Impossible de lire cette vidéo."));
      video.src = sourceUrl;
      video.load();
    });

    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("Les dimensions ou la durée de cette vidéo sont invalides.");
    }

    // Limite la surface de rendu à 1080 px : pas de canvas 4K sur mobile.
    const scale = Math.min(1, 1080 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(2, Math.round(sourceWidth * scale / 2) * 2);
    const height = Math.max(2, Math.round(sourceHeight * scale / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Impossible de préparer le filigrane.");

    const fps = 24;
    stream = canvas.captureStream(fps);
    const capturedVideo = video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
    const capture = capturedVideo.captureStream || capturedVideo.mozCaptureStream;
    let audioTracks: MediaStreamTrack[] = [];
    if (capture) {
      try { audioTracks = capture.call(video).getAudioTracks(); } catch { audioTracks = []; }
    }
    if (audioTracks.length) {
      audioTracks.forEach(track => stream?.addTrack(track));
    } else if (typeof AudioContext !== "undefined") {
      try {
        audioContext = new AudioContext();
        const source = audioContext.createMediaElementSource(video);
        const destination = audioContext.createMediaStreamDestination();
        source.connect(destination);
        destination.stream.getAudioTracks().forEach(track => stream?.addTrack(track));
        await audioContext.resume();
      } catch (error) {
        console.warn("Audio vidéo non disponible dans l’export :", error);
      }
    }

    const mimeTypes = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];
    const mimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error("Aucun format d’export vidéo compatible n’est disponible sur ce navigateur.");

    const pixels = width * height;
    const videoBitsPerSecond = Math.min(4_000_000, Math.max(1_200_000, Math.round(pixels * 1.5)));
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const recordingFinished = new Promise<Blob>((resolve, reject) => {
      recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || mimeType }));
      recorder!.onerror = () => reject(new Error("L’export vidéo a échoué."));
    });

    const logo = new Image();
    logo.src = "/brand/moshi-logo.jpg";
    try { await logo.decode(); } catch {
      throw new Error("Le logo Moshi est introuvable : export annulé pour éviter une vidéo sans filigrane.");
    }

    const author = creatorUsername?.trim().replace(/^@/, "") || "";
    const displayAuthor = author.slice(0, 28);
    const fontSize = Math.max(13, Math.round(width * 0.021));
    const padding = Math.max(9, Math.round(width * 0.012));
    const logoSize = Math.max(22, Math.round(fontSize * 1.65));
    const gap = Math.max(6, Math.round(fontSize * 0.45));
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    const brandWidth = context.measureText("Moshi").width;
    const authorText = displayAuthor ? `@${displayAuthor}` : "";
    const authorWidth = displayAuthor ? context.measureText(authorText).width : 0;
    const contentWidth = logoSize + gap + brandWidth + (displayAuthor ? gap + authorWidth : 0);
    const pillWidth = contentWidth + padding * 2;
    const pillHeight = Math.max(logoSize, fontSize) + padding * 2;
    const x = Math.max(padding, width - pillWidth - Math.max(12, Math.round(width * 0.025)));
    const y = Math.max(padding, height - pillHeight - Math.max(12, Math.round(height * 0.035)));

    let lastDrawAt = -Infinity;
    const drawFrame = (timestamp = 0) => {
      if (timestamp - lastDrawAt >= 1000 / fps) {
        lastDrawAt = timestamp;
        context.drawImage(video, 0, 0, width, height);
      context.save();
      context.globalAlpha = 0.9;
      context.shadowColor = "rgba(0,0,0,.35)";
      context.shadowBlur = Math.max(3, Math.round(width * 0.004));
      context.fillStyle = "rgba(0,0,0,.58)";
      const radius = pillHeight / 2;
      context.beginPath();
      if (typeof context.roundRect === "function") {
        context.roundRect(x, y, pillWidth, pillHeight, radius);
      } else {
        context.moveTo(x + radius, y);
        context.arcTo(x + pillWidth, y, x + pillWidth, y + pillHeight, radius);
        context.arcTo(x + pillWidth, y + pillHeight, x, y + pillHeight, radius);
        context.arcTo(x, y + pillHeight, x, y, radius);
        context.arcTo(x, y, x + pillWidth, y, radius);
        context.closePath();
      }
      context.fill();
      context.shadowBlur = 0;
      const logoY = y + (pillHeight - logoSize) / 2;
      context.drawImage(logo, x + padding, logoY, logoSize, logoSize);
      let textX = x + padding + logoSize + gap;
      context.textBaseline = "middle";
      context.fillStyle = "#fff";
      context.font = `800 ${fontSize}px Arial, sans-serif`;
      context.fillText("Moshi", textX, y + pillHeight / 2);
      textX += brandWidth;
      if (displayAuthor) {
        context.fillStyle = "rgba(255,255,255,.78)";
        context.font = `600 ${fontSize}px Arial, sans-serif`;
        context.fillText(authorText, textX + gap, y + pillHeight / 2, authorWidth);
      }
        context.restore();
      }
      if (!video.ended) animationFrame = requestAnimationFrame(drawFrame);
    };

    video.currentTime = 0;
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("ended", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("La lecture de la vidéo a été interrompue pendant l’export.")), { once: true });
      recorder!.start(1000);
      void video.play().then(() => drawFrame()).catch(reject);
    });

    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder.state !== "inactive") recorder.stop();
    const finalBlob = await recordingFinished;
    if (!finalBlob.size) throw new Error("Le fichier exporté est vide.");

    const isMp4 = (recorder.mimeType || mimeType).includes("mp4");
    const extension = isMp4 ? "mp4" : "webm";
    const creatorPart = safeFilePart(author);
    const filename = `Moshi${creatorPart ? `-${creatorPart}` : ""}-video.${extension}`;
    resultUrl = URL.createObjectURL(finalBlob);
    const anchor = document.createElement("a");
    anchor.href = resultUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    const urlToRevoke = resultUrl;
    window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 60_000);
    resultUrl = null;
  } catch (error) {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* arrêt déjà effectué */ }
    }
    throw error;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(sourceUrl);
    stream?.getTracks().forEach(track => track.stop());
    if (audioContext && audioContext.state !== "closed") {
      try { await audioContext.close(); } catch { /* fermeture best effort */ }
    }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
  }
}
