"use client";

import { useEffect, useState } from "react";
import { Gamepad2, Gift, Heart, MessageCircle, MoreHorizontal, Send, Share2, ShoppingBag, Smile, Sparkles, Users, X } from "lucide-react";

type Props = {
  isHost: boolean;
  isModerator: boolean;
  chatMessage: string;
  onChatChange: (value: string) => void;
  onSend: () => void;
  onGift: () => void;
  onShare: () => void;
  onMore: () => void;
  onLike: () => void;
  likeCount: number;
  /** Live vendeur : affiche le bouton boutique. */
  showShop?: boolean;
  onShop?: () => void;
  hasPinnedProduct?: boolean;
  /** Si défini, le champ de commentaire est verrouillé et affiche ce message. */
  commentLockedMessage?: string | null;
  /** Hôte : barre façon TikTok LIVE (boutons ronds, sans champ de commentaire). */
  onGuests?: () => void;
  onInteract?: () => void;
  onBeauty?: () => void;
  /** Incrémenté pour ouvrir le champ de commentaire de l'hôte (ex. depuis « Commenter »). */
  composeSignal?: number;
};

const round =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-xl active:scale-95 transition";

export default function LiveBottomBar({
  isHost,
  isModerator,
  chatMessage,
  onChatChange,
  onSend,
  onGift,
  onShare,
  onMore,
  onLike,
  likeCount,
  showShop = false,
  onShop,
  hasPinnedProduct = false,
  commentLockedMessage = null,
  onGuests,
  onInteract,
  onBeauty,
  composeSignal = 0,
}: Props) {
  const [composing, setComposing] = useState(false);
  useEffect(() => {
    if (composeSignal > 0) setComposing(true);
  }, [composeSignal]);

  const hostRound =
    "flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[#262626]/85 text-white backdrop-blur-xl active:scale-95 transition";

  if (isHost && !composing) {
    return (
      <div data-no-heart className="pointer-events-auto absolute inset-x-0 bottom-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onGuests} aria-label="Multi-invité" className={hostRound}>
              <Users size={23} className="text-moshi-pink" />
            </button>
            <button type="button" onClick={() => setComposing(true)} aria-label="Commenter" className={hostRound}>
              <MessageCircle size={22} />
            </button>
            {showShop && (
              <button type="button" onClick={onShop} aria-label="Boutique du live" className={`${hostRound} relative`}>
                <ShoppingBag size={22} />
                {hasPinnedProduct && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-moshi-pink" />}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onInteract} aria-label="Interagir" className={hostRound}>
              <Gamepad2 size={24} />
            </button>
            <button type="button" onClick={onBeauty} aria-label="Embellir" className={`${hostRound} relative`}>
              <Sparkles size={22} />
            </button>
            <button type="button" onClick={onMore} aria-label="Plus d’options" className={hostRound}>
              <MoreHorizontal size={24} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-no-heart
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-50 px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2"
    >
      <div className="mx-auto flex w-full max-w-2xl items-center gap-2">
        <div className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-black/45 px-3 backdrop-blur-xl">
          <Smile size={17} className="shrink-0 text-white/70" />
          <input
            value={chatMessage}
            onChange={(event) => onChatChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onSend();
            }}
            maxLength={500}
            disabled={!!commentLockedMessage}
            placeholder={commentLockedMessage || "Dis quelque chose…"}
            aria-label="Écrire un commentaire"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/60"
          />
          {!commentLockedMessage && chatMessage.trim().length > 0 && (
            <button
              type="button"
              onClick={onSend}
              aria-label="Envoyer le commentaire"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-moshi-gradient text-white"
            >
              <Send size={15} />
            </button>
          )}
        </div>

        {isHost && (
          <button type="button" onClick={() => setComposing(false)} aria-label="Fermer le champ de commentaire" className={round}>
            <X size={20} />
          </button>
        )}

        {!isHost && showShop && (
          <button type="button" onClick={onShop} aria-label="Boutique du live" className={`${round} relative !bg-gradient-to-br from-moshi-pink to-moshi-purple`}>
            <ShoppingBag size={20} />
            {hasPinnedProduct && <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white" />}
          </button>
        )}

        {!isHost && <button
          type="button"
          onClick={onGift}
          aria-label="Cadeaux"
          className={`${round} !bg-gradient-to-br from-moshi-pink via-moshi-purple to-moshi-blue`}
        >
          <Gift size={20} />
        </button>}

        {!isHost && <button type="button" onClick={onShare} aria-label="Partager le live" className={round}>
          <Share2 size={19} />
        </button>}

        {!isHost && <button type="button" onClick={onMore} aria-label="Plus d’options" className={`${round} relative`}>
          <MoreHorizontal size={21} />
          {isModerator && !isHost && (
            <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-gradient-to-r from-moshi-purple to-moshi-pink" />
          )}
        </button>}

        {!isHost && (
          <button type="button" onClick={onLike} aria-label="J’aime" className={`${round} relative`}>
            <Heart size={22} className="fill-moshi-pink text-moshi-pink" />
            <span className="absolute -right-1 -top-1 rounded-full bg-black/85 px-1 text-[8px] font-bold text-white">
              {likeCount.toLocaleString("fr-FR")}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
