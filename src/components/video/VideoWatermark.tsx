import Image from "next/image";

export default function VideoWatermark({ username, className = "" }: { username?: string | null; className?: string }) {
  const author = username?.trim().replace(/^@/, "");
  return (
    <div
      aria-label={author ? `Vidéo Moshi de @${author}` : "Vidéo Moshi"}
      className={`pointer-events-none absolute z-20 inline-flex max-w-[72%] items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-2 py-1 text-[10px] font-semibold leading-none text-white shadow-lg backdrop-blur-[3px] ${className}`}
    >
      <Image src="/brand/moshi-logo.jpg" alt="" width={22} height={22} unoptimized className="h-[18px] w-[18px] shrink-0 rounded-full object-cover" />
      {author && <span className="truncate drop-shadow-sm">@{author}</span>}
    </div>
  );
}
