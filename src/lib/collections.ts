/**
 * Card lists per collection, keyed by `app.collections.slug`.
 * Pure module: safe to import from client and server code alike.
 */

import type { TradeWindow } from "./trade-window";

function range(prefix: string, from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);
}

/** Visual themes; each one is a `[data-theme]` block in globals.css. */
export type ThemeId = "one-piece";

/**
 * Faces for special cards, each a `[data-special]` style in globals.css:
 * "sun" (gold foil with rays), "holo" (rainbow foil), "night" (night blue
 * with stars and gold lettering).
 */
export type SpecialStyle = "sun" | "holo" | "night";

/**
 * Cards that together form one picture once pasted. `codes` in reading
 * order (left to right, top to bottom) on a grid of `cols` columns.
 */
export type CardSet = { codes: readonly string[]; cols: number; name?: string };

/**
 * How a kind of card is drawn: "gold" (burnished gold frame and the
 * collection's special face) or "silver" (iridescent silver frame and a
 * glint across the face). Which kind gets which look is per collection.
 */
export type CardLook = "gold" | "silver";

type CollectionConfig = {
  name: string;
  shortName: string;
  blurb: string;
  theme: ThemeId;
  codes: readonly string[];
  codeHelp: string;
  /** Face of gold cards. */
  specialStyle: SpecialStyle;
  /** Foil cards ("cromadas"). */
  chrome: readonly string[];
  sets: readonly CardSet[];
  /** Look of specials (F1…). Default "gold". */
  specialLook?: CardLook;
  /** Look of chrome cards. Default "silver". */
  chromeLook?: CardLook;
  /**
   * When trades can be accepted. Without it, any time. Everything else
   * (publishing, offering, countering) is always open.
   */
  tradeWindow?: TradeWindow;
};

export const COLLECTIONS = {
  "rumbo-a-egghead": {
    name: "One Piece — Rumbo a Egghead",
    /** Name shown in the app chrome. */
    shortName: "Rumbo a Egghead",
    /** One-line description for the collection picker (UI copy). */
    blurb: "One Piece, Panini. 204 cromos.",
    theme: "one-piece",
    // Panini: 1–177 and F1–F27 (204 cards), in album order.
    codes: [...range("", 1, 177), ...range("F", 1, 27)],
    /** Human description of the valid codes, for messages (UI copy). */
    codeHelp: "Del 1 al 177, o especiales del F1 al F27.",
    specialStyle: "sun",
    // In this album the cromadas ("Brilli Brilli") are the showiest cards:
    // they get the gold look, and the F specials the iridescent silver.
    specialLook: "silver",
    chromeLook: "gold",
    // Trades are accepted at the weekend; offers can be made all week.
    tradeWindow: {
      timeZone: "Europe/Madrid",
      open: [{ from: "sat 00:00", to: "sun 23:59" }],
    },
    chrome: [
      "6", "10", "15", "19", "33", "36", "50", "55", "63", "78", "85", "91",
      "106", "113", "119", "132", "135", "147", "150", "153", "157", "159", "167", "177",
    ],
    sets: [
      { codes: ["1", "2", "3", "4"], cols: 2 },
      { codes: ["20", "21"], cols: 2 },
      { codes: ["41", "42"], cols: 2 },
      { codes: ["72", "73"], cols: 2 },
    ],
  },
} as const satisfies Record<string, CollectionConfig>;

export type CollectionSlug = keyof typeof COLLECTIONS;

export const DEFAULT_COLLECTION: CollectionSlug = "rumbo-a-egghead";

export function getCollectionConfig(slug: string) {
  return Object.hasOwn(COLLECTIONS, slug)
    ? COLLECTIONS[slug as CollectionSlug]
    : undefined;
}

/**
 * The collection's trade window, or undefined if trades are always open.
 * NEXT_PUBLIC_TRADE_WINDOW=off turns every window off (the local stack sets
 * it, so trades can be accepted any day while developing and testing).
 */
export function collectionTradeWindow(slug: string): TradeWindow | undefined {
  if (process.env.NEXT_PUBLIC_TRADE_WINDOW === "off") return undefined;
  const config: CollectionConfig | undefined = getCollectionConfig(slug);
  return config?.tradeWindow;
}

const codeSets = new Map<string, ReadonlySet<string>>(
  Object.entries(COLLECTIONS).map(([slug, c]) => [slug, new Set(c.codes)]),
);

/** "f07 " → "F7", "045" → "45". Does not check that the code exists. */
export function normalizeCardCode(input: string): string {
  const match = /^\s*([a-z]*)\s*0*(\d+)\s*$/i.exec(input);
  if (!match) return input.trim().toUpperCase();
  return `${match[1].toUpperCase()}${match[2]}`;
}

/** True if `code` (already normalized) belongs to the collection. */
export function isValidCardCode(slug: string, code: string): boolean {
  return codeSets.get(slug)?.has(code) ?? false;
}

/** Album position of a code (for sorting), or -1 if it does not exist. */
export function cardSortIndex(slug: string, code: string): number {
  const codes: readonly string[] =
    COLLECTIONS[slug as CollectionSlug]?.codes ?? [];
  return codes.indexOf(code);
}

/** Special cards (F1…) get the gold frame. */
export function isSpecialCode(code: string): boolean {
  return /^[A-Z]/.test(code);
}

/** Where a card sits in its set: piece `index` (1-based) of `size`. */
export type SetPiece = {
  set: CardSet;
  index: number;
  size: number;
  col: number;
  row: number;
  rows: number;
};

/**
 * What a card is (special, chrome, piece of a set) and how it is drawn:
 * `look` is null for a regular card.
 */
export type CardInfo = {
  special: boolean;
  chrome: boolean;
  piece: SetPiece | null;
  look: CardLook | null;
};

const cardInfos = new Map<string, Map<string, CardInfo>>(
  Object.entries(COLLECTIONS).map(([slug, c]) => {
    const config: CollectionConfig = c;
    const chrome = new Set(config.chrome);
    const pieces = new Map<string, SetPiece>();
    for (const set of config.sets) {
      const rows = Math.ceil(set.codes.length / set.cols);
      set.codes.forEach((code, i) =>
        pieces.set(code, {
          set,
          index: i + 1,
          size: set.codes.length,
          col: i % set.cols,
          row: Math.floor(i / set.cols),
          rows,
        }),
      );
    }
    const infos = new Map(
      config.codes.map((code): [string, CardInfo] => {
        const special = isSpecialCode(code);
        const isChrome = chrome.has(code);
        const look = special
          ? (config.specialLook ?? "gold")
          : isChrome
            ? (config.chromeLook ?? "silver")
            : null;
        return [code, { special, chrome: isChrome, piece: pieces.get(code) ?? null, look }];
      }),
    );
    return [slug, infos];
  }),
);

/** How to draw a card of a collection. Unknown codes are plain cards. */
export function cardInfo(slug: string, code: string): CardInfo {
  const special = isSpecialCode(code);
  return (
    cardInfos.get(slug)?.get(code) ?? {
      special,
      chrome: false,
      piece: null,
      look: special ? "gold" : null,
    }
  );
}

/** The sets of a collection, in album order. */
export function collectionSets(slug: string): readonly CardSet[] {
  const config: CollectionConfig | undefined = getCollectionConfig(slug);
  return config?.sets ?? [];
}

/** UI name of a set: its own, or its code range ("Conjunto 1 a 4"). */
export function setName(set: CardSet): string {
  return set.name ?? `Conjunto ${set.codes[0]} a ${set.codes.at(-1)}`;
}

/**
 * Error message (UI copy) for a typed code, or null if it is valid.
 * Shared by every code input so the wording is the same everywhere.
 */
export function cardCodeError(slug: string, raw: string): string | null {
  const code = normalizeCardCode(raw);
  if (!code) return "Escribe un código.";
  if (isValidCardCode(slug, code)) return null;
  const help = getCollectionConfig(slug)?.codeHelp ?? "";
  return `El ${code} no existe. ${help}`.trim();
}
