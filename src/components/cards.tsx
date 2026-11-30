"use client";

import { cn } from "cn";
import { Check, Plus } from "lucide-react";

import {
  albumStatus,
  faceLook,
  frameClass,
  frameDelay,
  ghostClass,
} from "@/components/card-utils";
import { useCardInfo } from "@/components/collection-context";
import type { SetPiece } from "@/lib/collections";

/*
 * Card pieces of the theme. Each copy is a card with a frame and a face:
 * wood and parchment for regular cards, silver with a passing glint for
 * chrome ("cromadas"), the collection's special face for specials (F1…).
 * Pieces of a set show their slice of a shared picture and which piece
 * they are. Photos are out of scope, so the picture area shows the code.
 *
 * Client components only because they read the collection from context;
 * the pure helpers are in card-utils.ts.
 */

/**
 * Corner mark from your private album: a check if you already have the
 * card, a plus if it would be new. `inAlbum` null shows nothing.
 */
export function AlbumMark({ inAlbum, className }: { inAlbum: boolean | null; className?: string }) {
  if (inAlbum === null) return null;
  const Icon = inAlbum ? Check : Plus;
  return (
    <span
      className={cn(
        "absolute -top-1.5 -right-1.5 z-[1] flex size-[18px] items-center justify-center rounded-full border-2 border-parchment",
        inAlbum ? "bg-ink text-parchment" : "bg-ok text-white",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-2.5" strokeWidth={3.6} />
      <span className="sr-only">{inAlbum ? "(ya la tienes)" : "(te falta)"}</span>
    </span>
  );
}

/** "2/4" (or "Pieza 2/4") pill on a piece of a set. */
export function PieceBadge({
  piece,
  long = false,
  className,
}: {
  piece: SetPiece | null;
  long?: boolean;
  className?: string;
}) {
  if (!piece) return null;
  return (
    <span
      className={cn(
        "flex items-center rounded-full bg-ok font-body font-extrabold text-white",
        long ? "h-[22px] px-2 text-xs" : "h-[15px] px-1 text-[10px]",
        className,
      )}
    >
      <span className="sr-only">Pieza </span>
      {long && <span aria-hidden="true">Pieza&nbsp;</span>}
      {piece.index}/{piece.size}
    </span>
  );
}

/** Full card with picture area and code, e.g. the card in a detail header. */
export function BigCard({
  code,
  className,
  size = "md",
}: {
  code: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const info = useCardInfo(code);
  const dims = {
    sm: "w-[78px] [--h:104px] text-[15px]",
    md: "w-[112px] [--h:152px] text-xl",
    lg: "w-[132px] [--h:180px] text-[22px]",
  }[size];
  const picture = faceLook(info, "bg-card-blank", "bg-panel-2");
  return (
    <div
      className={cn("shrink-0 rounded-xl p-[3px] shadow-card", frameClass(info), dims, className)}
      style={frameDelay(code)}
    >
      <div
        className={cn(
          "flex h-(--h) flex-col gap-[5px] rounded-[9px] p-[5px] text-ink",
          info.chrome ? "bg-[#eef0ec]" : "bg-parchment",
        )}
      >
        <div
          className={cn(
            "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[5px]",
            picture.className,
          )}
          style={picture.style}
        >
          <span aria-hidden="true" className={cn("font-display text-[1.75em]", ghostClass(info))}>
            {code}
          </span>
          <PieceBadge piece={info.piece} className="absolute bottom-1 left-1" />
        </div>
        <span className="px-0.5 font-display leading-none">{code}</span>
      </div>
    </div>
  );
}

/** Card held in hand: only the code, as in offers and trades. */
export function HandCard({
  code,
  className,
  size = "md",
  isNew = false,
  inAlbum = null,
}: {
  code: string;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** Added in this counter-offer: highlighted frame. */
  isNew?: boolean;
  inAlbum?: boolean | null;
}) {
  const info = useCardInfo(code);
  const face = faceLook(info, "bg-parchment");
  const dims = {
    sm: "w-[54px] h-[76px] text-base",
    md: "w-[66px] h-[92px] text-[19px]",
    lg: "w-[96px] h-[134px] text-2xl",
  }[size];
  return (
    <span
      className={cn(
        "relative inline-block shrink-0 rounded-lg p-0.5 shadow-card",
        isNew ? "bg-gold" : frameClass(info, "bg-wood"),
        className,
      )}
      style={frameDelay(code)}
    >
      <span
        className={cn(
          "relative flex items-end rounded-md p-1.5 font-display leading-none text-ink",
          face.className,
          dims,
        )}
        style={face.style}
      >
        {code}
        <PieceBadge piece={info.piece} className="absolute top-1 right-1" />
      </span>
      <AlbumMark inAlbum={inAlbum} />
    </span>
  );
}

/** Small card chip used in lists. */
export function MiniCard({
  code,
  className,
  size = "md",
  inAlbum = null,
}: {
  code: string;
  className?: string;
  size?: "sm" | "md";
  inAlbum?: boolean | null;
}) {
  const info = useCardInfo(code);
  const face = faceLook(info, "bg-parchment");
  return (
    <span
      className={cn(
        "relative inline-block shrink-0 rounded-[5px] p-0.5",
        frameClass(info, "bg-wood"),
        className,
      )}
      style={frameDelay(code)}
    >
      <span
        className={cn(
          "flex items-end justify-center rounded-[3px] pb-1 font-display leading-none text-ink",
          face.className,
          size === "md" ? "h-[46px] w-9 text-[15px]" : "h-[42px] w-8 text-sm",
        )}
        style={face.style}
      >
        {code}
      </span>
      <PieceBadge
        piece={info.piece}
        className="absolute -bottom-2 left-1/2 -translate-x-1/2 border border-parchment"
      />
      <AlbumMark inAlbum={inAlbum} />
    </span>
  );
}

/** A row of mini cards; pass `albumCodes` to mark the ones you would receive. */
export function MiniCards({
  codes,
  albumCodes = null,
}: {
  codes: string[];
  albumCodes?: readonly string[] | null;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {codes.map((c, i) => (
        <MiniCard key={`${c}-${i}`} code={c} inAlbum={albumStatus(albumCodes, c)} />
      ))}
    </span>
  );
}
