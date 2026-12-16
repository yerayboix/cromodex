import "server-only";

import { and, count, desc, eq, inArray, ne } from "drizzle-orm";

import { getDb } from "@/db";
import { collections, events, listings, negotiations, proposals, trades } from "@/db/schema";
import { freeRepeats } from "@/lib/card-stock";
import { collectionTradeWindow, isValidCardCode, normalizeCardCode } from "@/lib/collections";
import { OFFER_TTL_DAYS, isExpired, offerExpiresAt } from "@/lib/offer-expiry";
import { closedWindowMessage, tradeWindowState } from "@/lib/trade-window";

import { applyTradeToAlbum, revertTradeFromAlbums } from "./album";
import { getCardStock } from "./queries";
import { planRelease } from "./release";
import { TradeError } from "./errors";
import { isUuid } from "./ids";
import { stale as isStale } from "./offer-sql";

/*
 * Write side. Each function runs in one transaction, locks the rows it
 * decides on (FOR UPDATE) and records its domain events in the outbox.
 * Messages of TradeError are UI copy (Spanish).
 */

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Party = "owner" | "offerer";

export const MAX_COPIES = 10;
export const MAX_OFFER_CARDS = 10;

/** "A".."Z", then "AA", "AB"… for the n-th negotiation (0-based). */
export function negotiationAlias(n: number): string {
  let s = "";
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
}

/** Normalizes and validates a list of offered codes. */
export function parseCards(slug: string, raw: string[]): string[] {
  const cards = raw.map(normalizeCardCode).filter(Boolean);
  if (cards.length === 0) throw new TradeError("Añade al menos una carta.");
  if (cards.length > MAX_OFFER_CARDS) {
    throw new TradeError(`Como mucho ${MAX_OFFER_CARDS} cartas por oferta.`);
  }
  const wrong = cards.find((c) => !isValidCardCode(slug, c));
  if (wrong) throw new TradeError(`El ${wrong} no existe en esta colección.`);
  return cards;
}

function sameCards(a: string[], b: string[]) {
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.length === sb.length && sa.every((c, i) => c === sb[i]);
}

/**
 * Records a domain event in the outbox. `actorId` is who caused it, so
 * notifications never go to the person who did the action; events are
 * server-only, never sent to a client.
 */
async function emit(
  tx: Tx,
  actorId: string,
  type: string,
  payload: Record<string, unknown>,
) {
  await tx.insert(events).values({ type, payload: { ...payload, actorId } });
}

// -------------------------------------------------------------- listings

export async function publishListings(input: {
  userId: string;
  collectionId: string;
  slug: string;
  code: string;
  copies: number;
}): Promise<void> {
  const code = normalizeCardCode(input.code);
  if (!isValidCardCode(input.slug, code)) {
    throw new TradeError(`El ${code || "código"} no existe en esta colección.`);
  }
  const copies = Math.trunc(input.copies);
  if (!(copies >= 1 && copies <= MAX_COPIES)) {
    throw new TradeError(`Puedes publicar de 1 a ${MAX_COPIES} copias a la vez.`);
  }
  await getDb().transaction(async (tx) => {
    const rows = await tx
      .insert(listings)
      .values(
        Array.from({ length: copies }, () => ({
          collectionId: input.collectionId,
          ownerId: input.userId,
          cardCode: code,
        })),
      )
      .returning({ id: listings.id });
    for (const r of rows) {
      await emit(tx, input.userId, "listing.created", { listingId: r.id, cardCode: code });
    }
  });
}

/**
 * Publishes every repeat you have that is not on the table yet: per card,
 * your album copies minus the pasted one, the committed and the listed
 * (at most MAX_COPIES each). Returns how many cards went to the table.
 */
export async function publishAllRepeats(input: {
  userId: string;
  collectionId: string;
}): Promise<number> {
  const stock = await getCardStock(input.collectionId, input.userId);
  const rows = Object.entries(stock).flatMap(([code, s]) =>
    Array.from({ length: Math.min(MAX_COPIES, freeRepeats(s.copies, s)) }, () => ({
      collectionId: input.collectionId,
      ownerId: input.userId,
      cardCode: code,
    })),
  );
  if (rows.length === 0) throw new TradeError("Ya tienes en la mesa todas tus repetidas.");
  await getDb().transaction(async (tx) => {
    const made = await tx
      .insert(listings)
      .values(rows)
      .returning({ id: listings.id, cardCode: listings.cardCode });
    for (const r of made) {
      await emit(tx, input.userId, "listing.created", { listingId: r.id, cardCode: r.cardCode });
    }
  });
  return rows.length;
}

export async function withdrawListing(userId: string, listingId: string) {
  if (!isUuid(listingId)) throw new TradeError("Esta carta ya no está en la mesa.");
  await getDb().transaction(async (tx) => {
    const [listing] = await tx
      .select()
      .from(listings)
      .where(eq(listings.id, listingId))
      .for("update");
    if (!listing || listing.ownerId !== userId) {
      throw new TradeError("Esta carta no es tuya.");
    }
    if (listing.status !== "active") {
      throw new TradeError("Esta carta ya no está en la mesa.");
    }
    await tx
      .update(listings)
      .set({ status: "withdrawn" })
      .where(eq(listings.id, listingId));
    const cancelled = await closeOpen(tx, eq(negotiations.listingId, listingId), "cancelled");
    await emit(tx, userId, "listing.withdrawn", { listingId });
    for (const id of cancelled) {
      await emit(tx, userId, "negotiation.cancelled", { negotiationId: id, reason: "listing.withdrawn" });
    }
  });
}

/** Closes every open negotiation matching `where`; returns their ids. */
async function closeOpen(
  tx: Tx,
  where: ReturnType<typeof eq>,
  status: "cancelled" | "rejected" | "withdrawn",
) {
  const rows = await tx
    .update(negotiations)
    .set({ status, closedAt: new Date() })
    .where(and(where, eq(negotiations.status, "open")))
    .returning({ id: negotiations.id });
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------- negotiations

export async function makeOffer(input: {
  userId: string;
  slug: string;
  listingId: string;
  cards: string[];
}) {
  const cards = parseCards(input.slug, input.cards);
  await insertOffers(input.userId, input.listingId, [cards]);
}

/**
 * One offer per card, each with that card alone: the owner picks one, and
 * accepting it closes the rest. Cards you already offer alone on this
 * listing are skipped. Returns how many offers were made.
 */
export async function makeSeparateOffers(input: {
  userId: string;
  slug: string;
  listingId: string;
  cards: string[];
}) {
  const codes = [...new Set(parseCards(input.slug, input.cards))];
  return insertOffers(input.userId, input.listingId, codes.map((c) => [c]), {
    skipRepeated: true,
  });
}

async function insertOffers(
  userId: string,
  listingId: string,
  offers: string[][],
  { skipRepeated = false } = {},
) {
  if (!isUuid(listingId)) throw new TradeError("Esta carta ya no está en la mesa.");
  return getDb().transaction(async (tx) => {
    // Locking the listing also serializes alias assignment.
    const [listing] = await tx
      .select()
      .from(listings)
      .where(eq(listings.id, listingId))
      .for("update");
    if (!listing || listing.status !== "active") {
      throw new TradeError("Esta carta ya no está en la mesa.");
    }
    if (listing.ownerId === userId) {
      throw new TradeError("No puedes ofertar por tu propia carta.");
    }
    let toMake = offers;
    if (skipRepeated) {
      // The current proposal of each of your open offers on this card.
      const rows = await tx
        .select({ negotiationId: proposals.negotiationId, cards: proposals.cards })
        .from(proposals)
        .innerJoin(negotiations, eq(negotiations.id, proposals.negotiationId))
        .where(
          and(
            eq(negotiations.listingId, listing.id),
            eq(negotiations.offererId, userId),
            eq(negotiations.status, "open"),
          ),
        )
        .orderBy(desc(proposals.seq));
      const current = new Map<string, string[]>();
      for (const r of rows) if (!current.has(r.negotiationId)) current.set(r.negotiationId, r.cards);
      const alone = new Set([...current.values()].filter((c) => c.length === 1).map((c) => c[0]));
      toMake = offers.filter((cards) => !(cards.length === 1 && alone.has(cards[0])));
      if (toMake.length === 0) throw new TradeError("Ya ofreces cada una de esas cartas por separado.");
    }
    const [{ n }] = await tx
      .select({ n: count() })
      .from(negotiations)
      .where(eq(negotiations.listingId, listing.id));
    for (const [i, cards] of toMake.entries()) {
      const [neg] = await tx
        .insert(negotiations)
        .values({
          listingId: listing.id,
          offererId: userId,
          alias: negotiationAlias(n + i),
          turn: "owner",
        })
        .returning({ id: negotiations.id });
      await tx
        .insert(proposals)
        .values({ negotiationId: neg.id, by: "offerer", seq: 1, cards });
      await emit(tx, userId, "negotiation.offered", { negotiationId: neg.id, listingId: listing.id, cards });
    }
    return toMake.length;
  });
}

/**
 * Locks a negotiation's listing, then the negotiation itself (always in
 * that order, like the listing-level operations, to avoid deadlocks), and
 * returns the caller's side.
 */
async function lockNegotiation(tx: Tx, userId: string, negotiationId: string) {
  if (!isUuid(negotiationId)) throw new TradeError("Esta oferta ya no existe.");
  const [ref] = await tx
    .select({ listingId: negotiations.listingId })
    .from(negotiations)
    .where(eq(negotiations.id, negotiationId));
  if (!ref) throw new TradeError("Esta oferta ya no existe.");
  const [listing] = await tx
    .select()
    .from(listings)
    .where(eq(listings.id, ref.listingId))
    .for("update");
  const [neg] = await tx
    .select()
    .from(negotiations)
    .where(eq(negotiations.id, negotiationId))
    .for("update");
  const party: Party | null =
    listing.ownerId === userId ? "owner" : neg.offererId === userId ? "offerer" : null;
  if (!party) throw new TradeError("No participas en esta oferta.");
  if (neg.status !== "open" || listing.status !== "active") {
    throw new TradeError("Esta oferta ya está cerrada.");
  }
  return { neg, listing, party };
}

async function currentProposal(tx: Tx, negotiationId: string) {
  const [p] = await tx
    .select()
    .from(proposals)
    .where(eq(proposals.negotiationId, negotiationId))
    .orderBy(desc(proposals.seq))
    .limit(1);
  return p;
}

export async function counterOffer(input: {
  userId: string;
  slug: string;
  negotiationId: string;
  cards: string[];
  /** For tests. */
  now?: Date;
}) {
  const cards = parseCards(input.slug, input.cards);
  await getDb().transaction(async (tx) => {
    const { neg, party } = await lockNegotiation(tx, input.userId, input.negotiationId);
    if (neg.turn !== party) throw new TradeError("Ahora no te toca responder.");
    await assertNotExpired(tx, neg.id, input.now ?? new Date());
    const current = await currentProposal(tx, neg.id);
    if (sameCards(current.cards, cards)) {
      throw new TradeError("Cambia alguna carta antes de enviar la contraoferta.");
    }
    await tx
      .insert(proposals)
      .values({ negotiationId: neg.id, by: party, seq: current.seq + 1, cards });
    await tx
      .update(negotiations)
      .set({ turn: party === "owner" ? "offerer" : "owner" })
      .where(eq(negotiations.id, neg.id));
    await emit(tx, input.userId, "negotiation.countered", { negotiationId: neg.id, by: party, cards });
  });
}

export async function rejectOffer(userId: string, negotiationId: string) {
  await getDb().transaction(async (tx) => {
    const { neg, party } = await lockNegotiation(tx, userId, negotiationId);
    if (neg.turn !== party) throw new TradeError("Ahora no te toca responder.");
    await closeOpen(tx, eq(negotiations.id, neg.id), "rejected");
    await emit(tx, userId, "negotiation.rejected", { negotiationId: neg.id, by: party });
  });
}

/** Either side leaves an open negotiation, whoever has the turn. */
export async function withdrawFromNegotiation(userId: string, negotiationId: string) {
  await getDb().transaction(async (tx) => {
    const { neg, party } = await lockNegotiation(tx, userId, negotiationId);
    await closeOpen(tx, eq(negotiations.id, neg.id), "withdrawn");
    await emit(tx, userId, "negotiation.withdrawn", { negotiationId: neg.id, by: party });
  });
}

// ---------------------------------------------------------------- expiry

/**
 * Closes the open offers with no movement for a week (see
 * src/lib/offer-expiry.ts) and records one event each, so the side that
 * was waiting hears about it. Run by the scheduled dispatch; safe to run
 * concurrently (rows another run or an accept holds are skipped).
 */
export async function expireStaleOffers(now = new Date()): Promise<number> {
  return getDb().transaction(async (tx) => {
    const stale = await tx
      .select({ id: negotiations.id, turn: negotiations.turn })
      .from(negotiations)
      .where(
        and(
          eq(negotiations.status, "open"),
          isStale(now),
        ),
      )
      .limit(200)
      .for("update", { skipLocked: true });
    if (stale.length === 0) return 0;
    await tx
      .update(negotiations)
      .set({ status: "expired", closedAt: now })
      .where(inArray(negotiations.id, stale.map((n) => n.id)));
    // No actor: nobody did it, so nobody is left out of the notices.
    await tx.insert(events).values(
      stale.map((n) => ({
        type: "negotiation.expired",
        payload: { negotiationId: n.id, turn: n.turn },
      })),
    );
    return stale.length;
  });
}

/** Counters and accepts on an offer past its week are refused. */
async function assertNotExpired(tx: Tx, negotiationId: string, now: Date) {
  const current = await currentProposal(tx, negotiationId);
  if (current && isExpired(offerExpiresAt(current.createdAt), now)) {
    throw new TradeError(
      `Esta oferta ha caducado: llevaba ${OFFER_TTL_DAYS} días sin moverse.`,
    );
  }
}

// ---------------------------------------------------------------- accept

/**
 * Closes the deal atomically (see docs/architecture.md §6) and returns the
 * new trade id. Only inside the collection's trade window, if it has one;
 * `now` is for tests.
 */
export async function acceptOffer(userId: string, negotiationId: string, now = new Date()) {
  return getDb().transaction(async (tx) => {
    const { neg, listing, party } = await lockNegotiation(tx, userId, negotiationId);
    if (neg.turn !== party) throw new TradeError("Ahora no te toca responder.");
    await assertNotExpired(tx, neg.id, now);
    const [collection] = await tx
      .select({ slug: collections.slug })
      .from(collections)
      .where(eq(collections.id, listing.collectionId));
    const window = tradeWindowState(collectionTradeWindow(collection.slug), now);
    if (window.enabled && !window.open) throw new TradeError(closedWindowMessage(window));
    const current = await currentProposal(tx, neg.id);

    const [trade] = await tx
      .insert(trades)
      .values({
        negotiationId: neg.id,
        listingId: listing.id,
        ownerId: listing.ownerId,
        offererId: neg.offererId,
        ownerCard: listing.cardCode,
        offererCards: current.cards,
      })
      .returning({ id: trades.id });

    // Albums do not change yet: the cards change hands at the hand-over
    // (setTradeExchanged). Until then they are "on the way" / "committed".

    await tx
      .update(negotiations)
      .set({ status: "accepted", closedAt: new Date() })
      .where(eq(negotiations.id, neg.id));
    await tx
      .update(listings)
      .set({ status: "traded" })
      .where(eq(listings.id, listing.id));

    // Other offers on the same card.
    const sameListing = await closeOpen(
      tx,
      eq(negotiations.listingId, listing.id),
      "cancelled",
    );

    await emit(tx, userId, "trade.accepted", { tradeId: trade.id, negotiationId: neg.id, by: party });
    for (const id of sameListing) {
      await emit(tx, userId, "negotiation.cancelled", { negotiationId: id, reason: "listing.traded" });
    }

    // Each side may have more of the cards it gives "in play" (on the table,
    // in other offers) than it can still give: free the extra (release.ts).
    // No row locks needed: the updates below only touch rows still open or
    // active, and take the locks they need.
    const sides = [
      { userId: listing.ownerId, give: [listing.cardCode], isOfferer: false },
      { userId: neg.offererId, give: current.cards, isOfferer: true },
    ];
    for (const side of sides) {
      const plan = await planRelease(tx, {
        ...side,
        collectionId: listing.collectionId,
        tradeSaved: true,
        negotiationId: neg.id,
      });
      for (const l of plan.listings) {
        const [taken] = await tx
          .update(listings)
          .set({ status: "withdrawn" })
          .where(and(eq(listings.id, l.id), eq(listings.status, "active")))
          .returning({ id: listings.id });
        if (!taken) continue;
        const closed = await closeOpen(tx, eq(negotiations.listingId, l.id), "cancelled");
        await emit(tx, userId, "listing.withdrawn", { listingId: l.id });
        await emit(tx, userId, "listing.released", { listingId: l.id, ownerId: side.userId, code: l.code });
        for (const id of closed) {
          await emit(tx, userId, "negotiation.cancelled", { negotiationId: id, reason: "listing.withdrawn" });
        }
      }
      const offers = plan.offers.length
        ? await closeOpen(tx, inArray(negotiations.id, plan.offers.map((o) => o.id)), "cancelled")
        : [];
      for (const id of offers) {
        await emit(tx, userId, "negotiation.cancelled", { negotiationId: id, reason: "cards.traded" });
      }
    }
    return trade.id;
  });
}

/**
 * Marks (or unmarks) that the cards of a trade were handed over. Either of
 * the two members can do it, and undo it if they got it wrong.
 */
export async function setTradeExchanged(userId: string, tradeId: string, exchanged: boolean) {
  return getDb().transaction(async (tx) => {
    const t = await lockOwnTrade(tx, userId, tradeId);
    if (t.cancelledAt) throw new TradeError("Este trato está cancelado.");
    if ((t.exchangedAt !== null) === exchanged) return; // already so
    await tx
      .update(trades)
      .set(
        exchanged
          ? { exchangedAt: new Date(), exchangedBy: userId }
          : { exchangedAt: null, exchangedBy: null },
      )
      .where(eq(trades.id, tradeId));

    // The cards changed hands: both albums follow (or go back on undo).
    if (exchanged) {
      // In user id order, so concurrent hand-overs cannot deadlock.
      const sides = [
        { userId: t.ownerId, give: [t.ownerCard], receive: t.offererCards },
        { userId: t.offererId, give: t.offererCards, receive: [t.ownerCard] },
      ].sort((a, b) => a.userId.localeCompare(b.userId));
      for (const side of sides) {
        await applyTradeToAlbum(tx, { ...side, tradeId, collectionId: t.collectionId });
      }
    } else {
      await revertTradeFromAlbums(tx, tradeId, t.collectionId);
    }
    await emit(tx, userId, exchanged ? "trade.exchanged" : "trade.unexchanged", { tradeId });
  });
}

/**
 * Calls off an accepted trade before the hand-over. Either member can. The
 * owner's card goes back on the table as a new listing with no offers (the
 * offers closed on accepting stay closed); albums were not touched yet.
 */
export async function cancelTrade(userId: string, tradeId: string) {
  return getDb().transaction(async (tx) => {
    const t = await lockOwnTrade(tx, userId, tradeId);
    if (t.cancelledAt) throw new TradeError("Este trato ya está cancelado.");
    if (t.exchangedAt) {
      throw new TradeError("Ya marcasteis las cartas como entregadas. Deshazlo antes de cancelar.");
    }
    await tx
      .update(trades)
      .set({ cancelledAt: new Date(), cancelledBy: userId })
      .where(eq(trades.id, tradeId));
    const [listing] = await tx
      .insert(listings)
      .values({ collectionId: t.collectionId, ownerId: t.ownerId, cardCode: t.ownerCard })
      .returning({ id: listings.id });
    const by: Party = t.ownerId === userId ? "owner" : "offerer";
    await emit(tx, userId, "trade.cancelled", { tradeId, by, listingId: listing.id });
    await emit(tx, userId, "listing.created", { listingId: listing.id, cardCode: t.ownerCard });
  });
}

/** Locks a trade the user took part in, with its collection. */
async function lockOwnTrade(tx: Tx, userId: string, tradeId: string) {
  if (!isUuid(tradeId)) throw new TradeError("Ese trato no existe.");
  const [t] = await tx.select().from(trades).where(eq(trades.id, tradeId)).for("update");
  if (!t || (t.ownerId !== userId && t.offererId !== userId)) {
    throw new TradeError("Solo las dos personas del trato pueden cambiarlo.");
  }
  const [listing] = await tx
    .select({ collectionId: listings.collectionId })
    .from(listings)
    .where(eq(listings.id, t.listingId));
  return { ...t, collectionId: listing.collectionId };
}

/**
 * What accepting would cancel, for the confirmation dialog. Read-only and
 * from the viewer's side only.
 */
export async function previewAccept(userId: string, negotiationId: string) {
  if (!isUuid(negotiationId)) return null;
  const db = getDb();
  const [neg] = await db
    .select()
    .from(negotiations)
    .where(eq(negotiations.id, negotiationId));
  if (!neg || neg.status !== "open") return null;
  const [listing] = await db.select().from(listings).where(eq(listings.id, neg.listingId));
  const [{ n: otherOffers }] = await db
    .select({ n: count() })
    .from(negotiations)
    .where(
      and(
        eq(negotiations.listingId, listing.id),
        eq(negotiations.status, "open"),
        ne(negotiations.id, neg.id),
      ),
    );
  const current = await db
    .select()
    .from(proposals)
    .where(eq(proposals.negotiationId, neg.id))
    .orderBy(desc(proposals.seq))
    .limit(1);
  // What accepting would free on the viewer's own side only: their offers
  // and listings, never the other member's.
  const isOfferer = neg.offererId === userId;
  const plan = await planRelease(db, {
    userId,
    collectionId: listing.collectionId,
    give: isOfferer ? (current[0]?.cards ?? []) : [listing.cardCode],
    tradeSaved: false,
    negotiationId: neg.id,
    isOfferer,
  });
  return {
    otherOffers,
    conflicts: plan.offers.map((o) => ({ code: o.code, cards: o.cards })),
    released: plan.listings.map((l) => l.code),
  };
}
