import { cn } from "cn";

import type { CardInfo, SetPiece } from "@/lib/collections";

/*
 * Pure helpers for drawing cards, safe on the server and the client.
 * The card components themselves live in cards.tsx.
 */

/** Album status of a code, or null when the album is not in use. */
export function albumStatus(albumCodes: readonly string[] | null | undefined, code: string) {
  return albumCodes ? albumCodes.includes(code) : null;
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

/**
 * Frame of a card by its look: burnished gold, iridescent silver, or the
 * `regular` one (wood).
 */
export function frameClass(info: CardInfo, regular = "frame-regular") {
  return info.look === "gold" ? "frame-gold" : info.look === "silver" ? "frame-silver" : regular;
}

/**
 * Background of a card face or picture area. `plain` is the background of a
 * regular card (a colour or the lined paper); set pieces show their slice of
 * the shared picture on `pieceBg`.
 */
export function faceLook(
  info: CardInfo,
  plain: string,
  pieceBg = "bg-parchment",
): { className: string; style?: React.CSSProperties } {
  if (info.look === "gold") return { className: "face-special" };
  return {
    className: cn(
      info.look === "silver" ? "face-chrome" : info.piece ? pieceBg : plain,
      info.piece && "face-mural",
    ),
    style: info.piece ? pieceStyle(info.piece) : undefined,
  };
}

/**
 * Body of a full card (around the picture, behind the code), with a thin
 * light rim inside the frame for gold and silver cards.
 */
export function bodyClass(info: CardInfo) {
  if (info.look === "gold") return "card-body-gold text-[#6b3d06]";
  if (info.look === "silver") return "card-body-silver text-ink";
  return "bg-parchment text-ink";
}

/** Colours of the "Cromada" pill on the board, by look. */
export function lookPillClass(info: CardInfo) {
  return info.look === "gold" ? "bg-[#f7de8a] text-[#6b3d06]" : "bg-[#dde4ea] text-[#2a3a46]";
}

/** Dashed outline of an empty album slot, tinted by the card's look. */
export function emptySlotClass(info: CardInfo) {
  if (info.look === "gold") return "outline-[#e9c46a]/70 hover:outline-[#e9c46a]";
  if (info.look === "silver") return "outline-[#dce6ee]/75 hover:outline-[#dce6ee]";
  return "outline-muted-table/45 hover:outline-muted-table";
}

/** Code colour in an empty album slot, by look. */
export function emptySlotText(info: CardInfo) {
  if (info.look === "gold") return "text-[#e9c46a]";
  if (info.look === "silver") return "text-[#c9d5de]";
  return "text-muted-table/80";
}

/** This piece's slice of its set's shared picture. */
export function pieceStyle(p: SetPiece): React.CSSProperties {
  const cols = p.set.cols;
  const x = cols > 1 ? (p.col / (cols - 1)) * 100 : 0;
  const y = p.rows > 1 ? (p.row / (p.rows - 1)) * 100 : 0;
  return {
    backgroundSize: `${cols * 100}% ${p.rows * 100}%, auto`,
    backgroundPosition: `${x}% ${y}%, 0 0`,
  };
}

/** Text colour of the faint code drawn in a picture area. */
export function ghostClass(info: CardInfo) {
  if (info.look === "gold") return "";
  return info.look === "silver" ? "text-[#b7bfc2]" : "text-[#d0bc93]";
}

/** Words describing a card's kind, for labels and screen readers (UI copy). */
export function kindWords(info: CardInfo): string[] {
  const words: string[] = [];
  if (info.kind) words.push(info.kind.name.toLowerCase());
  else {
    if (info.special) words.push("especial");
    if (info.chrome) words.push("cromada");
  }
  if (info.piece) words.push(`pieza ${info.piece.index} de ${info.piece.size}`);
  return words;
}
