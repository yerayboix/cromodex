import { cn } from "cn";
import { Check, Plus } from "lucide-react";

import { isSpecialCode } from "@/lib/collections";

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

/** Album status of a code, or null when the album is not in use. */
export function albumStatus(albumCodes: readonly string[] | null | undefined, code: string) {
  return albumCodes ? albumCodes.includes(code) : null;
}

/*
 * Card pieces of the theme. Each copy on the table is a card with a frame
 * (wood for regular codes, gold for specials) and a parchment face. Photos
 * are out of scope for now, so the picture area shows the code on lined
 * paper; the layout already leaves room for an image.
 */

function frameClass(code: string) {
  return isSpecialCode(code) ? "frame-special" : "frame-regular";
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
  const dims = {
    sm: "w-[78px] [--h:104px] text-[15px]",
    md: "w-[112px] [--h:152px] text-xl",
    lg: "w-[132px] [--h:180px] text-[22px]",
  }[size];
  return (
    <div
      className={cn(
        "shrink-0 rounded-xl p-[3px] shadow-card",
        frameClass(code),
        dims,
        className,
      )}
      style={frameDelay(code)}
    >
      <div className="flex h-(--h) flex-col gap-[5px] rounded-[9px] bg-parchment p-[5px] text-ink">
        <div className="bg-card-blank flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[5px]">
          <span
            aria-hidden="true"
            className="font-display text-[1.75em] text-[#d0bc93]"
          >
            {code}
          </span>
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
  const dims = {
    sm: "w-[54px] h-[76px] text-base",
    md: "w-[66px] h-[92px] text-[19px]",
    lg: "w-[96px] h-[134px] text-2xl",
  }[size];
  return (
    <span
      className={cn(
        "relative inline-block shrink-0 rounded-lg p-0.5 shadow-card",
        isNew ? "bg-gold" : isSpecialCode(code) ? "frame-special" : "bg-wood",
        className,
      )}
      style={frameDelay(code)}
    >
      <span
        className={cn(
          "flex items-end rounded-md bg-parchment p-1.5 font-display leading-none text-ink",
          dims,
        )}
      >
        {code}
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
  return (
    <span
      className={cn(
        "relative inline-block shrink-0 rounded-[5px] p-0.5",
        isSpecialCode(code) ? "frame-special" : "bg-wood",
        className,
      )}
      style={frameDelay(code)}
    >
      <span
        className={cn(
          "flex items-end justify-center rounded-[3px] bg-parchment pb-1 font-display leading-none text-ink",
          size === "md" ? "h-[46px] w-9 text-[15px]" : "h-[42px] w-8 text-sm",
        )}
      >
        {code}
      </span>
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

/** "45", "45 y 15", "45, 15 y F12" (UI copy). */
export function joinCodes(codes: string[]): string {
  if (codes.length <= 1) return codes.join("");
  return `${codes.slice(0, -1).join(", ")} y ${codes.at(-1)}`;
}

/**
 * Start offset of the special frame animation, stable per seed (a listing id
 * or a code), so cards on the same table do not turn in sync.
 */
export function frameDelay(seed: string): React.CSSProperties {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return { "--frame-delay": `-${(h % 30) / 10}s` } as React.CSSProperties;
}
