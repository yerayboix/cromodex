import "server-only";

import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";

import type { getDb } from "@/db";
import { albumEntries, listings, negotiations, proposals, trades } from "@/db/schema";

/*
 * When a trade is accepted, the member who gives cards may have more of
 * those cards "in play" than they can still give: other copies on the table
 * and other offers that hand them over. This decides what to free.
 *
 * With an album: per card given, you can still give copies − 1 (the pasted
 * one) − the copies committed in trades not handed over yet. Anything in
 * play beyond that is freed: first your listings with no offers, then your
 * offers (newest first), then your listings that have offers.
 *
 * Without an album nobody knows how many copies you have, so only the old
 * rule applies, to the offerer: their other offers that hand over any of
 * the same codes are cancelled; listings are left alone.
 */

type Db = ReturnType<typeof getDb>;
type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ReleasePlan = {
  /** Listings to take off the table, with their code. */
  listings: { id: string; code: string }[];
  /** Offers to cancel: the card they were for and the clashing codes. */
  offers: { id: string; code: string; cards: string[] }[];
};

export async function planRelease(
  db: Executor,
  args: {
    userId: string;
    collectionId: string;
    /** Codes this member gives in the trade being accepted. */
    give: string[];
    /** Whether the trade is already saved (it then counts as committed). */
    tradeSaved: boolean;
    /** The negotiation being accepted, which is never released. */
    negotiationId: string;
    /** Whether this member is the offerer (for the no-album rule). */
    isOfferer: boolean;
  },
): Promise<ReleasePlan> {
  const { userId, collectionId, give, tradeSaved, negotiationId, isOfferer } = args;
  const plan: ReleasePlan = { listings: [], offers: [] };
  const givenCodes = [...new Set(give)];
  if (givenCodes.length === 0) return plan;

  const [album, pending, myListings, myOffers] = await Promise.all([
    db
      .select({ code: albumEntries.cardCode, copies: albumEntries.copies })
      .from(albumEntries)
      .where(and(eq(albumEntries.userId, userId), eq(albumEntries.collectionId, collectionId))),
    db
      .select({ ownerId: trades.ownerId, ownerCard: trades.ownerCard, offererCards: trades.offererCards })
      .from(trades)
      .innerJoin(listings, eq(listings.id, trades.listingId))
      .where(
        and(
          eq(listings.collectionId, collectionId),
          or(eq(trades.ownerId, userId), eq(trades.offererId, userId)),
          isNull(trades.exchangedAt),
          isNull(trades.cancelledAt),
        ),
      ),
    db
      .select({ id: listings.id, code: listings.cardCode, createdAt: listings.createdAt })
      .from(listings)
      .where(
        and(
          eq(listings.collectionId, collectionId),
          eq(listings.ownerId, userId),
          eq(listings.status, "active"),
        ),
      ),
    db
      .select({ id: negotiations.id, code: listings.cardCode, createdAt: negotiations.createdAt })
      .from(negotiations)
      .innerJoin(listings, eq(listings.id, negotiations.listingId))
      .where(
        and(
          eq(listings.collectionId, collectionId),
          eq(negotiations.offererId, userId),
          eq(negotiations.status, "open"),
          ne(negotiations.id, negotiationId),
        ),
      ),
  ]);

  // Current proposal of each of my open offers.
  const offerCards = new Map<string, string[]>();
  if (myOffers.length > 0) {
    const rows = await db
      .select({ negotiationId: proposals.negotiationId, cards: proposals.cards, seq: proposals.seq })
      .from(proposals)
      .where(inArray(proposals.negotiationId, myOffers.map((o) => o.id)))
      .orderBy(desc(proposals.seq));
    for (const r of rows) if (!offerCards.has(r.negotiationId)) offerCards.set(r.negotiationId, r.cards);
  }
  const offers = myOffers
    .map((o) => ({ ...o, cards: offerCards.get(o.id) ?? [] }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const released = new Set<string>();
  const releaseOffer = (o: (typeof offers)[number]) => {
    if (released.has(o.id)) return;
    released.add(o.id);
    const cards = [...new Set(o.cards.filter((c) => givenCodes.includes(c)))];
    plan.offers.push({ id: o.id, code: o.code, cards });
  };

  if (album.length === 0) {
    if (!isOfferer) return plan;
    for (const o of offers) {
      if (givenCodes.some((c) => o.cards.includes(c))) releaseOffer(o);
    }
    return plan;
  }

  const copies = new Map(album.map((a) => [a.code, a.copies]));
  const committed = new Map<string, number>();
  const commit = (code: string) => committed.set(code, (committed.get(code) ?? 0) + 1);
  for (const t of pending) for (const c of t.ownerId === userId ? [t.ownerCard] : t.offererCards) commit(c);
  if (!tradeSaved) for (const c of give) commit(c);

  // Listings with open offers are the last to go.
  const withOffers = new Set<string>();
  if (myListings.length > 0) {
    const rows = await db
      .select({ listingId: negotiations.listingId })
      .from(negotiations)
      .where(
        and(
          inArray(negotiations.listingId, myListings.map((l) => l.id)),
          eq(negotiations.status, "open"),
        ),
      );
    for (const r of rows) withOffers.add(r.listingId);
  }
  const newestFirst = [...myListings].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  for (const code of givenCodes) {
    const available = Math.max(0, (copies.get(code) ?? 0) - 1 - (committed.get(code) ?? 0));
    const inPlay = () =>
      newestFirst.filter((l) => l.code === code && !released.has(l.id)).length +
      offers
        .filter((o) => !released.has(o.id))
        .reduce((n, o) => n + o.cards.filter((c) => c === code).length, 0);

    const queue = [
      ...newestFirst.filter((l) => l.code === code && !withOffers.has(l.id)).map((l) => ({ kind: "listing" as const, l })),
      ...offers.filter((o) => o.cards.includes(code)).map((o) => ({ kind: "offer" as const, o })),
      ...newestFirst.filter((l) => l.code === code && withOffers.has(l.id)).map((l) => ({ kind: "listing" as const, l })),
    ];
    for (const item of queue) {
      if (inPlay() <= available) break;
      if (item.kind === "listing") {
        if (released.has(item.l.id)) continue;
        released.add(item.l.id);
        plan.listings.push({ id: item.l.id, code });
      } else {
        releaseOffer(item.o);
      }
    }
  }
  return plan;
}
