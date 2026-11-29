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
        <Loader2 className="w-12 h