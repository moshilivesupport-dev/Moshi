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

type CapturableVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

export async function exportVideoWithMoshiWatermark(videoUrl: string, creatorUsername: string) {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("L’export vidéo filigrané n’est pas pris en charge par ce navigateur. Mets Safari ou Chrome à jour.");
  }

  // Le lecteur consomme directement l’endpoint Moshi : pas de copie Blob complète en RAM.
  // Cela évite de doubler la mémoire vidéo sur les téléphones.
  const source = new URL(videoUrl, window.location.href);
  if (source.origin !== window.location.origin) {
    throw new Error("Le téléchargement filigrané doit passer par le lecteur sécurisé Moshi.");
  }

  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.crossOrigin = "anonymous";
  video.muted = false;

  let outputStream: MediaStream | null = null;
  let sourceStream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let animationFrame = 0;
  let recorder: MediaRecorder | null = null;
  let resultUrl: string | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Impossible de lire cette vidéo. Vérifie ta connexion et les autorisations de téléchargement."));
      video.src = source.toString();
      video.load();
    });

    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("Les dimensions ou la durée de cette vidéo sont invalides.");
    }

    // Résolution limitée à 1080 px pour contenir la mémoire utilisée sur mobile.
    const scale = Math.min(1, 1080 / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(2, Math.round((sourceWidth * scale) / 2) * 2);
    const height = Math.max(2, Math.round((sourceHeight * scale) / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Impossible de préparer le filigrane vidéo.");

    const fps = 30;
    outputStream = canvas.captureStream(fps);

    // Réutilise l’audio original lorsqu’il est exposé par le navigateur.
    const capturableVideo = video as CapturableVideo;
    const capture = capturableVideo.captureStream || capturableVideo.mozCaptureStream;
    if (capture) {
      try {
        sourceStream = capture.call(video);
        sourceStream.getAudioTracks().forEach(track => outputStream?.addTrack(track));
      } catch (error) {
        console.warn("Capture directe de l’audio indisponible, essai Web Audio :", error);
      }
    }

    if (!outputStream.getAudioTracks().length && typeof AudioContext !== "undefined") {
      try {
        audioContext = new AudioContext();
        const audioSource = audioContext.createMediaElementSource(video);
        const destination = audioContext.createMediaStreamDestination();
        audioSource.connect(destination);
        destination.stream.getAudioTracks().forEach(track => outputStream?.addTrack(track));
        await audioContext.resume();
      } catch (error) {
        console.error("Impossible de préparer la piste audio :", error);
        throw new Error("L’audio ne peut pas être conservé sur ce navigateur. Essaie avec Safari ou Chrome à jour.");
      }
    }

    if (!outputStream.getAudioTracks().length) {
      throw new Error("Impossible de garantir la conservation du son pendant l’export.");
    }

    const mimeTypes = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const supportedMimeTypes = mimeTypes.filter(type => MediaRecorder.isTypeSupported(type));
    const isAppleMobile =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const mimeType = isAppleMobile
      ? supportedMimeTypes.find(type => type.includes("mp4"))
      : supportedMimeTypes[0];
    if (!mimeType) {
      throw new Error(
        isAppleMobile
          ? "Safari ne propose pas l’export MP4 nécessaire à la galerie iPhone. Mets iOS à jour puis réessaie."
          : "Aucun format vidéo compatible n’est disponible sur ce navigateur."
      );
    }

    const pixels = width * height;
    const videoBitsPerSecond = Math.min(5_000_000, Math.max(1_500_000, Math.round(pixels * 2)));
    recorder = new MediaRecorder(outputStream, { mimeType, videoBitsPerSecond, audioBitsPerSecond: 128_000 });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = event => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    const recordingFinished = new Promise<Blob>((resolve, reject) => {
      recorder!.onstop = () => resolve(new Blob(chunks, { type: recorder!.mimeType || mimeType }));
      recorder!.onerror = () => reject(new Error("L’enregistrement du fichier filigrané a échoué."));
    });

    // Utilise exclusivement le véritable fichier de marque déjà présent dans le dépôt.
    // Il s’agit du même asset que celui affiché par VideoWatermark.tsx.
    const logo = new Image();
    logo.src = "/brand/moshi-logo.jpg";
    try {
      await logo.decode();
    } catch {
      throw new Error("Le véritable logo Moshi du dépôt est introuvable. Aucun faux logo ne sera utilisé.");
    }

    const author = creatorUsername?.trim().replace(/^@/, "").slice(0, 28) || "";
    const authorLabel = author ? `@${author}` : "";
    const fontSize = Math.max(13, Math.round(width * 0.022));
    const padding = Math.max(8, Math.round(width * 0.012));
    // Conserve le ratio réel de l’image (le fichier du dépôt est en 3:2).
    const logoWidth = Math.max(34, Math.round(width * 0.105));
    const logoHeight = Math.round(logoWidth * (logo.height / logo.width));
    const gap = authorLabel ? Math.max(7, Math.round(fontSize * 0.55)) : 0;
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    const authorWidth = authorLabel ? context.measureText(authorLabel).width : 0;
    const pillHeight = Math.max(logoHeight, authorLabel ? fontSize : 0) + padding * 2;
    const pillWidth = logoWidth + (authorLabel ? gap + authorWidth : 0) + padding * 2;
    const marginX = Math.max(12, Math.round(width * 0.025));
    const marginY = Math.max(12, Math.round(height * 0.035));
    const x = Math.max(padding, width - pillWidth - marginX);
    const y = Math.max(padding, height - pillHeight - marginY);

    let lastDrawAt = -Infinity;
    const drawFrame = (timestamp = 0) => {
      if (timestamp - lastDrawAt >= 1000 / fps) {
        lastDrawAt = timestamp;
        context.drawImage(video, 0, 0, width, height);
        context.save();
        context.globalAlpha = 0.94;
        context.shadowColor = "rgba(0,0,0,.32)";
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

        const logoY = y + (pillHeight - logoHeight) / 2;
        context.drawImage(logo, x + padding, logoY, logoWidth, logoHeight);
        if (authorLabel) {
          context.font = `700 ${fontSize}px Arial, sans-serif`;
          context.textBaseline = "middle";
          context.fillStyle = "#fff";
          context.fillText(authorLabel, x + padding + logoWidth + gap, y + pillHeight / 2, authorWidth);
        }
        context.restore();
      }
      if (!video.ended && !video.error) animationFrame = requestAnimationFrame(drawFrame);
    };

    video.currentTime = 0;
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("ended", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("La lecture a été interrompue pendant l’export.")), { once: true });
      recorder!.start(1000);
      void video.play().then(() => drawFrame()).catch(() => reject(new Error("Le navigateur a bloqué la lecture nécessaire à l’export. Relance le téléchargement.")));
    });

    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder.state !== "inactive") recorder.stop();
    const finalBlob = await recordingFinished;
    if (!finalBlob.size) throw new Error("Le fichier vidéo exporté est vide.");

    const isMp4 = (recorder.mimeType || mimeType).toLowerCase().includes("mp4");
    const extension = isMp4 ? "mp4" : "webm";
    const creatorPart = safeFilePart(author);
    const filename = `Moshi${creatorPart ? `-${creatorPart}` : ""}-video.${extension}`;
    const exportedFile = new File([finalBlob], filename, { type: finalBlob.type || mimeType, lastModified: Date.now() });
    resultUrl = URL.createObjectURL(finalBlob);
    const anchor = document.createElement("a");
    anchor.href = resultUrl;
    anchor.download = filename;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    const urlToRevoke = resultUrl;
    window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 60_000);
    resultUrl = null;
    return exportedFile;
  } catch (error) {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch { /* l’enregistreur est déjà arrêté */ }
    }
    throw error;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    outputStream?.getTracks().forEach(track => track.stop());
    sourceStream?.getTracks().forEach(track => track.stop());
    if (audioContext && audioContext.state !== "closed") {
      try { await audioContext.close(); } catch { /* fermeture best effort */ }
    }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
  }
}
