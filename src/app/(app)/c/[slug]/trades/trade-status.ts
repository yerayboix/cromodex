import type { TradeView } from "@/server/queries";

/** A trade from the viewer's side, for its row and its status controls. */
export function tradeSides(t: TradeView) {
  const iAmOwner = t.myRole === "owner";
  const otherName = iAmOwner ? t.offererName : t.ownerName;
  const who = (side: TradeView["exchangedBy"]) =>
    side === null ? null : side === t.myRole ? "tú" : otherName;
  return {
    iAmOwner,
    otherName,
    give: iAmOwner ? [t.ownerCard] : t.offererCards,
    receive: iAmOwner ? t.offererCards : [t.ownerCard],
    status: t.cancelledAt ? "cancelled" : t.exchangedAt ? "exchanged" : "pending",
    markedBy: who(t.exchangedBy),
    cancelledBy: who(t.cancelledBy),
  } as const;
}
