"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { 
  ArrowLeft, 
  Music, 
  X, 
  Play, 
  Pause,
  Camera
} from "lucide-react";

// Liste de musiques de démo (tu pourras les remplacer par tes propres sons)
const DEMO_MUSICS = [
  { id: "1", title: "Afrobeat Vibes", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
  { id: "2", title: "Guitar Acoustic", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
  { id: "3", title: "Electronic Dance", url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" },
];

export default function RecordVideoPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  
  // Références pour l'API Audio
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [filter, setFilter] = useState("none");
  const [error, setError] = useState<string | null>(null);
  
  // Gestion de la musique
  const [showMusicMenu, setShowMusicMenu] = useState(false);
  const [selectedMusic, setSelectedMusic] = useState<string | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // 1. Démarrer la caméra
  useEffect(() => {
    async function startCamera() {
      try {
        // On demande la vidéo (caméra arrière) et l'audio (micro)
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" }, 
          audio: true, 
        });
        
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error("Erreur caméra:", err);
        setError("Impossible d'accéder à la caméra ou au micro.");
      }
    }
    startCamera();

    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  // 2. Gérer l'écoute de la musique (Preview avant enregistrement)
  const toggleMusicPreview = (musicUrl: string) => {
    if (!audioRef.current) return;
    
    if (isPlayingPreview) {
      audioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      audioRef.current.src = musicUrl;
      audioRef.current.play();
      setIsPlayingPreview(true);
    }
  };

  const selectMusic = (url: string) => {
    setSelectedMusic(url);
    setShowMusicMenu(false);
    if (audioRef.current && isPlayingPreview) {
      audioRef.current.pause();
      setIsPlayingPreview(false);
    }
  };

  // 3. Démarrer l'enregistrement (avec mixage audio si musique)
  const startRecording = async () => {
    if (!stream) return;

    try {
      let finalStream = stream;

      // SI UNE MUSIQUE EST SÉLECTIONNÉE : On mixe le micro et la musique
      if (selectedMusic) {
        // Initialiser le contexte audio
        if (!audioContextRef.current) {
          audioContextRef.current = new AudioContext();
        }
        const ctx = audioContextRef.current;
        
        // Créer le nœud de destination qui contiendra le son final
        if (!audioDestinationRef.current) {
          audioDestinationRef.current = ctx.createMediaStreamDestination();
        }
        const destination = audioDestinationRef.current;

        // 1. Source : Micro de l'utilisateur
        const micSource = ctx.createMediaStreamSource(stream);
        micSource.connect(destination);

        // 2. Source : Musique
        const audioElement = new Audio(selectedMusic);
        audioElement.loop = true; // La musique tourne en boucle
        await audioElement.play();
        
        const musicSource = ctx.createMediaStreamSource(
          ctx.createMediaElementSource(audioElement)
        );
        musicSource.connect(destination);

        // 3. On combine la vidéo du stream original avec le son mixé
        finalStream = new MediaStream([
          ...stream.getVideoTracks(),
          ...destination.stream.getAudioTracks()
        ]);
      }

      // Création du MediaRecorder avec le flux final
      const recorder = new MediaRecorder(finalStream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        
        // Ici, tu devras uploader ce blob vers R2 
        // (via ton API /api/upload avec FormData)
        console.log("Vidéo prête :", url);
        
        // Simulation : on redirige vers la page de création pour l'instant
        alert("Vidéo enregistrée avec succès !");
        router.push("/create"); 
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);

    } catch (err) {
      console.error("Erreur de mixage :", err);
      alert("Erreur lors de la préparation de la vidéo.");
    }
  };

  // 4. Arrêter l'enregistrement
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <main className="flex min-h-[100dvh] flex-col bg-black text-white relative">
      {/* Élément Audio caché pour la preview */}
      <audio ref={audioRef} onEnded={() => setIsPlayingPreview(false)} />

      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between p-4 bg-gradient-to-b from-black/60 to-transparent">
        <button onClick={() => router.back()} className="p-2 bg-black/40 rounded-full">
          <ArrowLeft size={24} />
        </button>
        
        {/* Bouton Ajouter Musique */}
        <button 
          onClick={() => setShowMusicMenu(true)}
          className="flex items-center gap-2 px-4 py-2 bg-black/40 backdrop-blur-md rounded-full text-sm font-semibold border border-white/20"
        >
          <Music size={16} />
          {selectedMusic ? "Musique ajoutée" : "Ajouter une musique"}
        </button>
        
        <div className="w-10" />
      </header>

      {/* Zone Vidéo */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="h-full w-full object-cover"
          style={{ filter: filter }}
        />
        
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-4 text-center">
            <p className="text-red-400">{error}</p>
          </div>
        )}
      </div>

      {/* Contrôles (Filtres + Bouton Enregistrer) */}
      <div className="z-20 p-6 bg-gradient-to-t from-black/80 to-transparent">
        
        {/* Sélecteur de filtres */}
        <div className="flex gap-3 overflow-x-auto pb-4 justify-center hide-scrollbar">
          <button onClick={() => setFilter("none")} className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap ${filter === "none" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Normal
          </button>
          <button onClick={() => setFilter("grayscale(100%)")} className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap ${filter === "grayscale(100%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Noir & Blanc
          </button>
          <button onClick={() => setFilter("sepia(100%)")} className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap ${filter === "sepia(100%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Sépia
          </button>
          <button onClick={() => setFilter("saturate(200%) contrast(120%)")} className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap ${filter === "saturate(200%) contrast(120%)" ? "bg-white text-black" : "bg-gray-800 text-white"}`}>
            Vif
          </button>
        </div>

        {/* Bouton d'enregistrement central */}
        <div className="flex justify-center items-center h-20">
          {!isRecording ? (
            <button
              onClick={startRecording}
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center transition-transform active:scale-95"
            >
              <div className="w-16 h-16 rounded-full bg-red-500" />
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center transition-transform active:scale-95 animate-pulse"
            >
              <div className="w-10 h-10 rounded-md bg-red-500" />
            </button>
          )}
        </div>
      </div>

      {/* MODALE : Choix de la musique */}
      {showMusicMenu && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col justify-end">
          <div className="bg-[#1A1A1A] rounded-t-3xl p-6 h-2/3 flex flex-col">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-bold">Choisir une musique</h2>
              <button onClick={() => setShowMusicMenu(false)} className="p-2 bg-gray-800 rounded-full">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              {DEMO_MUSICS.map((music) => (
                <div 
                  key={music.id} 
                  className={`flex items-center justify-between p-3 rounded-xl border ${selectedMusic === music.url ? 'border-purple-500 bg-purple-500/10' : 'border-gray-800 bg-gray-900'}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gray-800 rounded-lg flex items-center justify-center text-purple-400">
                      <Music size={20} />
                    </div>
                    <span className="font-semibold text-sm">{music.title}</span>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => toggleMusicPreview(music.url)}
                      className="p-2 bg-gray-800 rounded-full text-white"
                    >
                      {isPlayingPreview && selectedMusic === music.url ? <Pause size={16} /> : <Play size={16} />}
                    </button>
                    <button 
                      onClick={() => selectMusic(music.url)}
                      className="px-4 py-1.5 bg-purple-600 rounded-full text-xs font-bold"
                    >
                      Utiliser
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}