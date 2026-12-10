"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";

export type LiveReactionCanvasHandle = {
  emit: (count?: number) => void;
};

type Particle = {
  kind: "heart" | "emoji" | "sparkle";
  value: string;
  x: number;
  y: number;
  originX: number;
  size: number;
  age: number;
  duration: number;
  speedY: number;
  drift: number;
  wave: number;
  phase: number;
  rotation: number;
  rotationSpeed: number;
  scale: number;
};

type Props = {
  reducedMotion?: boolean;
  maxParticles?: number;
};

const HEARTS = ["#FF72B6", "#B77BFF", "#65BFFF"];
const EMOJIS = ["🥰", "😍", "😻", "😹", "😊", "👍"];
const SPARKLES = ["✨", "⭐", "💫"];

const LiveReactionCanvas = forwardRef<LiveReactionCanvasHandle, Props>(
  function LiveReactionCanvas({ reducedMotion = false, maxParticles = 72 }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const particlesRef = useRef<Particle[]>([]);
    const frameRef = useRef<number | null>(null);
    const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
    const reducedMotionRef = useRef(reducedMotion);

    useEffect(() => {
      reducedMotionRef.current = reducedMotion;
    }, [reducedMotion]);

    useEffect(() => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d", {
        alpha: true,
        desynchronized: true,
      });
      if (!canvas || !context) return;

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        sizeRef.current = { width: rect.width, height: rect.height, dpr };
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize();
      const observer =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(resize)
          : null;
      observer?.observe(canvas);
      window.addEventListener("resize", resize);

      let lastTime = 0;

      const drawHeart = (particle: Particle) => {
        const ctx = context;
        const scale = particle.size / 32;
        const color = particle.value;
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.scale(scale * particle.scale, scale * particle.scale);
        ctx.shadowColor = color;
        ctx.shadowBlur = 15;
        const gradient = ctx.createLinearGradient(-13, -15, 14, 17);
        gradient.addColorStop(0, "#FFFFFF");
        gradient.addColorStop(0.22, color);
        gradient.addColorStop(1, color === HEARTS[0] ? "#D82D91" : color === HEARTS[1] ? "#7040D8" : "#2879D9");
        ctx.beginPath();
        ctx.moveTo(0, 15);
        ctx.bezierCurveTo(-3, 12, -17, 2, -15, -7);
        ctx.bezierCurveTo(-13, -18, -1, -19, 0, -9);
        ctx.bezierCurveTo(4, -19, 16, -17, 16, -7);
        ctx.bezierCurveTo(17, 2, 5, 12, 0, 15);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      };

      const draw = (timestamp: number) => {
        if (!lastTime) lastTime = timestamp;
        const delta = Math.min((timestamp - lastTime) / 16.67, 2.5);
        lastTime = timestamp;

        const { width, height } = sizeRef.current;
        context.clearRect(0, 0, width, height);

        const particles = particlesRef.current;
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.age += delta * 16.67;
          const progress = p.age / p.duration;
          if (progress >= 1) {
            particles.splice(i, 1);
            continue;
          }

          const t = p.age / 1000;
          p.y -= p.speedY * delta;
          p.x = p.originX + Math.sin(t * p.wave + p.phase) * p.drift;
          p.rotation += p.rotationSpeed * delta;
          p.scale = Math.min(1.12, p.scale + 0.055 * delta);

          const fadeIn = Math.min(1, p.age / 110);
          const fadeOut = Math.min(1, (1 - progress) * 4);
          context.globalAlpha = fadeIn * fadeOut;

          if (p.kind === "heart") {
            drawHeart(p);
          } else {
            context.save();
            context.translate(p.x, p.y);
            context.rotate(p.rotation);
            context.scale(p.scale, p.scale);
            context.shadowColor =
              p.kind === "sparkle" ? "#FFFFFF" : "#C58BFF";
            context.shadowBlur = p.kind === "sparkle" ? 13 : 9;
            context.font = `${p.size}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(p.value, 0, 0);
            context.restore();
          }
          context.globalAlpha = 1;
        }

        if (particles.length) {
          frameRef.current = requestAnimationFrame(draw);
        } else {
          frameRef.current = null;
          lastTime = 0;
          context.clearRect(0, 0, width, height);
        }
      };

      const start = () => {
        if (frameRef.current === null) {
          lastTime = 0;
          frameRef.current = requestAnimationFrame(draw);
        }
      };

      (canvas as HTMLCanvasElement & { __moshiStart?: () => void }).__moshiStart = start;

      return () => {
        observer?.disconnect();
        window.removeEventListener("resize", resize);
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        particlesRef.current = [];
        delete (canvas as HTMLCanvasElement & { __moshiStart?: () => void }).__moshiStart;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      emit(count = 1) {
        const useReducedMotion = reducedMotionRef.current;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const { width, height } = sizeRef.current;
        if (!width || !height) return;

        const amount = Math.max(1, Math.min(4, count));
        for (let i = 0; i < amount; i++) {
          if (particlesRef.current.length >= maxParticles) {
            particlesRef.current.splice(0, Math.min(3, particlesRef.current.length));
          }
          const roll = Math.random();
          const kind: Particle["kind"] =
            roll < 0.48 ? "heart" : roll < 0.84 ? "emoji" : "sparkle";
          const value =
            kind === "heart"
              ? HEARTS[Math.floor(Math.random() * HEARTS.length)]
              : kind === "emoji"
                ? EMOJIS[Math.floor(Math.random() * EMOJIS.length)]
                : SPARKLES[Math.floor(Math.random() * SPARKLES.length)];

          // Zone d'apparition stable en bas à droite, sans masquer le centre du live.
          const x = width * (0.86 + (Math.random() - 0.5) * 0.09);
          const y = height * (0.84 + (Math.random() - 0.5) * 0.045);
          particlesRef.current.push({
            kind,
            value,
            x,
            y,
            originX: x,
            size: kind === "heart" ? 25 + Math.random() * 12 : 21 + Math.random() * 12,
            age: 0,
            duration: useReducedMotion ? 700 : 1850 + Math.random() * 650,
            speedY: useReducedMotion ? 0.2 : 1.05 + Math.random() * 1.05,
            drift: useReducedMotion ? 0 : 9 + Math.random() * 18,
            wave: useReducedMotion ? 0 : 2.1 + Math.random() * 1.5,
            phase: Math.random() * Math.PI * 2,
            rotation: useReducedMotion ? 0 : (Math.random() - 0.5) * 0.35,
            rotationSpeed: useReducedMotion ? 0 : (Math.random() - 0.5) * 0.025,
            scale: 0.45,
          });
        }

        const start = (canvas as HTMLCanvasElement & { __moshiStart?: () => void }).__moshiStart;
        start?.();
      },
    }), [maxParticles]);

    return (
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-[45] h-full w-full"
        aria-hidden="true"
      />
    );
  }
);

export default LiveReactionCanvas;
