"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { 
  ArrowLeft, Music, X, Play, Pause, Loader2
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Sound = {
  id: string;
  title: string;
  artist: string | null;
  url: string;
};

export default function RecordVideoPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [filter, setFilter] = useState("none");
  const [error, setError] = useState<string | null>(null);
  
  const [isUploading, setIsUploading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  // Gestion des musiques
  const [showMusicMenu, setShowMusicMenu] = useState(false);
  const [sounds, setSounds] = useState<Sound[]>([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [selectedMusic, setSelectedMusic] = useState<Sound | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);

  // Récupérer l'utilisateur
  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setUserId(user.id);
    };
    getUser();
  }, [supabase]);

  // Récupérer les musiques depuis Supabase quand on ouvre le menu
  useEffect(() => {
    if (!showMusicMenu || sounds.length > 0) return;

    const fetchSounds = async () => {
      setLoadingSounds(true);
      const { data, error } = await supabase
        .from("sounds")
        .select("id, title, artist, url")
        .order("created_at", { ascending: false });

      if (!error && data) {
        setSounds(data);
      }
      setLoadingSounds(false);
    };

    fetchSounds();
  }, [showMusicMenu, sounds.length, supabase]);

  // Démarrer la caméra
  useEffect(() => {
    async function startCamera() {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" }, 
          audio: true, 
        });
        setStream(mediaStream);
        if (videoRef.current) videoRef.current.srcObject = mediaStream;
      } catch (err) {
        console.error("Erreur caméra:", err);
        setError("Impossible d'accéder à la caméra ou au micro.");
      }
    }
    startCamera();
    return () => {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (audioContextRef.current) audioContextRef.current.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMusicPreview = (music: Sound) => {
    if (!audioRef.current) return;
    if (isPlayingPreview && selectedMusic?.id === music.id) {
      audioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      audioRef.current.src = music.url;
      audioRef.current.play();
      setIsPlayingPreview(true);
      setSelectedMusic(music);
    }
  };

  const confirmMusic = (music: Sound) => {
    setSelectedMusic(music);
    setShowMusicMenu(false);
    if (audioRef.current && isPlayingPreview) {
      audioRef.current.pause();
      setIsPlayingPreview(false);
    }
  };

  const startRecording = async () => {
    if (!stream) return;

    try {
      let finalStream = stream;

      if (selectedMusic) {
        if (!audioContextRef.current) {
          // @ts-expect-error - webkitAudioContext n'est pas reconnu par TypeScript
          audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
        }
        const ctx = audioContextRef.current;
        if (!audioDestinationRef.current) {
          audioDestinationRef.current = ctx.createMediaStreamDestination();
        }
        const destination = audioDestinationRef.current;

        const micSource = ctx.createMediaStreamSource(stream);
        micSource.connect(destination);

        const audioElement = new Audio(selectedMusic.url);
        audioElement.loop = true; 
        const musicSource = ctx.createMediaElementSource(audioElement);
        musicSource.connect(destination);
        await audioElement.play();

        finalStream = new MediaStream([
          ...stream.getVideoTracks(),
          ...destination.stream.getAudioTracks()
        ]);
      }

      const recorder = new MediaRecorder(finalStream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        setIsUploading(true);
        try {
          const blob = new Blob(chunks, { type: "video/webm" });
          const formData = new FormData();
          formData.append("file", blob, `video-${Date.now()}.webm`);
          formData.append("folder", "videos");

          const res = await fetch("/api/upload", { method: "POST", body: formData });
          if (!res.ok) {
            const errorData = await res.json().catch(() => null);
            throw new Error(errorData?.error || `Erreur serveur (${res.status})`);
          }
          const data = await res.json();
          if (data.error) throw new Error(data.error);

          if (userId) {
            const { error: dbError } = await supabase.from("videos").insert({
              user_id: userId,
              url: data.url,
              caption: `Vidéo enregistrée ${selectedMusic ? `avec la musique : ${selectedMusic.title}` : ""}`,
              status: "published",
            });
            if (dbError) throw dbError;
          }

          router.replace("/");
          router.refresh();
        } catch (err) {
          console.error("Erreur upload:", err);
          alert(err instanceof Error ? err.message : "Erreur lors de la publication.");
          setIsUploading(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Erreur de mixage :", err);
      alert("Erreur lors de la préparation de la vidéo.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  if (isUploading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-black text-white p-6">
        <Loader2 className="w-12 h-12 animate-spin text-purple-500 mb-4" />
        <h2 className="text-xl font-bold mb-2">Publication en cours...</h2>
        <p className="text-sm text-gray-400 text-center">
          Ta vidéo est en cours d'envoi. Ne ferme pas cette page.
        </p>
      </div>
    );
  }

  return (
    <main className="flex min-h-[100dvh] flex-col bg-black text-white relative">
      <audio ref={audioRef} onEnded={() => setIsPlayingPreview(false)} />

      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between p-4 bg-gradient-to-b from-black/60 to-transparent">
        <button onClick={() => router.back()} className="p-2 bg-black/40 rounded-full">
          <ArrowLeft size={24} />
        </button>
        
        <button 
          onClick={() => setShowMusicMenu(true)}
          className="flex items-center gap-2 px-4 py-2 bg-black/40 backdrop-blur-md rounded-full text-sm font-semibold border border-white/20"
        >
          <Music size={16} />
          {selectedMusic ? "Musique ajoutée" : "Ajouter une musique"}
        </button>
        
        <div className="w-10" />
      </header>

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

      <div className="z-20 p-6 bg-gradient-to-t from-black/80 to-transparent">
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
              {loadingSounds ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
                </div>
              ) : sounds.length === 0 ? (
                <div className="text-center py-10 text-gray-400">
                  Aucune musique disponible pour le moment.
                </div>
              ) : (
                sounds.map((music) => (
                  <div 
                    key={music.id} 
                    className={`flex items-center justify-between p-3 rounded-xl border ${selectedMusic?.id === music.id ? 'border-purple-500 bg-purple-500/10' : 'border-gray-800 bg-gray-900'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gray-800 rounded-lg flex items-center justify-center text-purple-400">
                        <Music size={20} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm">{music.title}</p>
                        {music.artist && <p className="text-xs text-gray-400">{music.artist}</p>}
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => toggleMusicPreview(music)}
                        className="p-2 bg-gray-800 rounded-full text-white"
                      >
                        {isPlayingPreview && selectedMusic?.id === music.id ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                      <button 
                        onClick={() => confirmMusic(music)}
                        className="px-4 py-1.5 bg-purple-600 rounded-full text-xs font-bold"
                      >
                        Utiliser
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}