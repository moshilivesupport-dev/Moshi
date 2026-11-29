"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Circle, Loader2, StopCircle } from "lucide-react";

export default function RecordVideoPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedChunks, setRecordedChunks] = useState<Blob[]>([]);
  const [filter, setFilter] = useState("none"); // Filtre CSS
  const [error, setError] = useState<string | null>(null);

  // 1. Démarrer la caméra au chargement
  useEffect(() => {
    async function startCamera() {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" }, // Caméra frontale
          audio: true, // Micro activé
        });
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error("Erreur caméra:", err);
        setError("Impossible d'accéder à la caméra. Vérifie tes permissions.");
      }
    }
    startCamera();

    // Nettoyage : couper la caméra quand on quitte la page
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // 2. Démarrer l'enregistrement
  const startRecording = () => {
    if (!stream) return;
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      
      // Ici, tu devras uploader ce blob vers R2 et rediriger
      console.log("Vidéo enregistrée:", url);
      alert("Vidéo enregistrée ! (Prêt pour l'upload vers R2)");
      router.push("/create"); // Pour l'instant on redirige vers l'upload
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
  };

  // 3. Arrêter l'enregistrement
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <main className="flex min-h-[100dvh] flex-col bg-black text-white">
      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between p-4 bg-gradient-to-b from-black/60 to-transparent">
        <button onClick={() => router.back()} className="p-2">
          <ArrowLeft size={24} />
        </button>
        <h1 className="font-bold">Enregistrer</h1>
        <div className="w-8" />
      </header>

      {/* Zone Vidéo */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover"
          style={{ filter: filter }} // Application du filtre CSS
        />
        
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-4 text-center">
            <p className="text-red-400">{error}</p>
          </div>
        )}
      </div>

      {/* Contrôles (Filtres + Bouton Enregistrer) */}
      <div className="z-20 p-6 bg-gradient-to-t from-black/80 to-transparent">
        {/* Sélecteur de filtres basique */}
        <div className="flex gap-3 overflow-x-auto pb-4 justify-center">
          <button onClick={() => setFilter("none")} className={`px-4 py-2 rounded-full text-xs font-bold ${filter === "none" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Normal
          </button>
          <button onClick={() => setFilter("grayscale(100%)")} className={`px-4 py-2 rounded-full text-xs font-bold ${filter === "grayscale(100%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Noir & Blanc
          </button>
          <button onClick={() => setFilter("sepia(100%)")} className={`px-4 py-2 rounded-full text-xs font-bold ${filter === "sepia(100%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Sépia
          </button>
          <button onClick={() => setFilter("saturate(200%)")} className={`px-4 py-2 rounded-full text-xs font-bold ${filter === "saturate(200%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Vif
          </button>
        </div>

        {/* Bouton d'enregistrement central */}
        <div className="flex justify-center items-center h-20">
          {!isRecording ? (
            <button
              onClick={startRecording}
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center"
            >
              <div className="w-16 h-16 rounded-full bg-red-500" />
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center"
            >
              <div className="w-10 h-10 rounded-md bg-red-500" />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}