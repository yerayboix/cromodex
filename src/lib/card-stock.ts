/**
 * What a member holds of each card, from their album and their trades.
 * Pure module, for the album and the publish and offer warnings.
 */

export type CardStock = {
  /** Copies in the album. */
  copies: number;
  /** Copies given in accepted trades not handed over yet. */
  committed: number;
  /** Copies received in accepted trades not handed over yet. */
  incoming: number;
  /** Active listings of this card on the table. */
  listed: number;
};

export const NO_STOCK: CardStock = { copies: 0, committed: 0, incoming: 0, listed: 0 };

/** Repeats you can still trade: copies minus the pasted one, the committed and the listed. */
export function freeRepeats(copies: number, s: Pick<CardStock, "committed" | "listed">) {
  return Math.max(0, copies - 1 - s.committed - s.listed);
}

/**
 * Warning (UI copy) when you are about to give `wanted` copies of `code`
 * that your album says you cannot spare, or null. `alreadyListed` excludes
 * the copies on the table (when publishing, they are not given twice).
 * Nothing is said to members without an album.
 */
export function stockWarning(
  stock: Record<string, CardStock>,
  code: string,
  wanted: number,
): { title: string; detail: string; tone: "incoming" | "short" } | null {
  const albumStarted = Object.values(stock).some((s) => s.copies > 0);
  if (!albumStarted || wanted < 1) return null;
  const s = stock[code] ?? NO_STOCK;
  if (s.copies === 0 && s.incoming > 0) {
    return {
      tone: "incoming",
      title: `El ${code} aún está en camino.`,
      detail:
        "Te lo van a dar en un trato que todavía no habéis marcado como entregado. Si ese trato se cancela, no podrás darla.",
    };
  }
  const free = freeRepeats(s.copies, s);
  if (wanted <= free) return null;
  if (s.copies === 0) {
    return {
      tone: "short",
      title: `Según tu álbum, no tienes el ${code}.`,
      detail: "Si la tienes, apúntala en tu álbum.",
    };
  }
  const parts = [`Tienes ${s.copies}`, "una pegada en el álbum"];
  if (s.committed > 0) parts.push(`${s.committed} comprometida${s.committed > 1 ? "s" : ""} en tratos`);
  if (s.listed > 0) parts.push(`${s.listed} ya en la mesa`);
  return {
    tone: "short",
    title:
      free === 0
        ? `No te quedan repetidas libres del ${code}.`
        : `Das ${wanted} del ${code}, pero solo tienes ${free} libre${free > 1 ? "s" : ""}.`,
    detail: `${parts[0]}: ${parts.slice(1).join(", ")}.`,
  };
}
