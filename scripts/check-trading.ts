/**
 * Business-rule checks of src/server/trading.ts against the LOCAL Supabase
 * stack. Run: npm run local:check. Creates its own listings; never touches
 * the cloud project (the URL guard below refuses anything non-local).
 */
import { and, eq, sql } from "drizzle-orm";

import { getDb } from "../src/db";
import {
  collections,
  events,
  listings,
  negotiations,
  profiles,
  proposals,
  trades,
} from "../src/db/schema";
import { renderMessage } from "../src/server/notifications/messages";
import { notificationsFor } from "../src/server/notifications/rules";
import { getListing } from "../src/server/queries";
import { collectionTradeWindow } from "../src/lib/collections";
import { tradeWindowState } from "../src/lib/trade-window";
import { TradeError } from "../src/server/errors";
import {
  acceptOffer,
  counterOffer,
  expireStaleOffers,
  makeOffer,
  makeSeparateOffers,
  publishListings,
  rejectOffer,
  withdrawFromNegotiation,
  withdrawListing,
} from "../src/server/trading";

const url = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error("Refusing to run against a non-local database");
}


const slug = "rumbo-a-egghead";
let failures = 0;

function ok(name: string, cond: boolean, detail = "") {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function rejects(name: string, fn: () => Promise<unknown>, message?: string) {
  try {
    await fn();
    ok(name, false, "did not throw");
  } catch (e) {
    const good = e instanceof TradeError && (!message || e.message.includes(message));
    ok(name, good, e instanceof Error ? e.message : String(e));
  }
}

async function main() {
  const db = getDb();
  const [col] = await db.select().from(collections).where(eq(collections.slug, slug));
  const users = await db.select().from(profiles);
  const id = (name: string) => users.find((u) => u.displayName.startsWith(name))!.id;
  const ana = id("Ana");
  const marcos = id("Marcos");
  const laura = id("Laura");

  const newListing = async (owner: string, code: string) => {
    await publishListings({ userId: owner, collectionId: col.id, slug, code, copies: 1 });
    const all = await db.select().from(listings).where(eq(listings.ownerId, owner));
    return all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  };
  const openNeg = async (listingId: string, offerer: string) => {
    const rows = await db.select().from(negotiations).where(eq(negotiations.listingId, listingId));
    return rows.filter((n) => n.offererId === offerer && n.status === "open").at(-1)!;
  };

  // --- publishing
  await rejects("publish rejects an unknown code", () =>
    publishListings({ userId: ana, collectionId: col.id, slug, code: "F28", copies: 1 }),
  );
  await rejects("publish rejects 0 copies", () =>
    publishListings({ userId: ana, collectionId: col.id, slug, code: "1", copies: 0 }),
  );
  await rejects("publish rejects 11 copies", () =>
    publishListings({ userId: ana, collectionId: col.id, slug, code: "1", copies: 11 }),
  );

  // --- offers
  const l1 = await newListing(ana, "101");
  await rejects("owner cannot offer on own card", () =>
    makeOffer({ userId: ana, slug, listingId: l1.id, cards: ["5"] }),
  );
  await rejects("offer rejects unknown codes", () =>
    makeOffer({ userId: marcos, slug, listingId: l1.id, cards: ["5", "999"] }),
  );
  await rejects("offer needs at least one card", () =>
    makeOffer({ userId: marcos, slug, listingId: l1.id, cards: [] }),
  );
  await makeOffer({ userId: marcos, slug, listingId: l1.id, cards: ["5", "5"] });
  const n1 = await openNeg(l1.id, marcos);
  ok("first offer gets alias A and owner's turn", n1.alias === "A" && n1.turn === "owner");

  await rejects("offerer cannot counter out of turn", () =>
    counterOffer({ userId: marcos, slug, negotiationId: n1.id, cards: ["6"] }),
  );
  await rejects("offerer cannot accept out of turn", () => acceptOffer(marcos, n1.id));
  await rejects("third party cannot reject", () => rejectOffer(laura, n1.id), "No participas");
  await rejects("counter must change something", () =>
    counterOffer({ userId: ana, slug, negotiationId: n1.id, cards: ["5", "5"] }),
  );
  await counterOffer({ userId: ana, slug, negotiationId: n1.id, cards: ["5", "6"] });
  const n1b = (await db.select().from(negotiations).where(eq(negotiations.id, n1.id)))[0];
  ok("counter passes the turn to the offerer", n1b.turn === "offerer");
  await rejects("owner cannot accept own counter", () => acceptOffer(ana, n1.id));

  // --- concurrent accepts on the same card: exactly one wins
  await makeOffer({ userId: laura, slug, listingId: l1.id, cards: ["9"] });
  const n2 = await openNeg(l1.id, laura);
  ok("second offer gets alias B", n2.alias === "B");
  const results = await Promise.allSettled([acceptOffer(marcos, n1.id), acceptOffer(ana, n2.id)]);
  const wins = results.filter((r) => r.status === "fulfilled").length;
  ok("two simultaneous accepts: exactly one succeeds", wins === 1, results.map((r) => r.status).join(","));
  const loser = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
  ok("the loser gets a readable error", loser?.reason instanceof TradeError, String(loser?.reason?.message));
  const t = await db.select().from(trades).where(eq(trades.listingId, l1.id));
  ok("one trade row for the card", t.length === 1);
  const after = await db.select().from(negotiations).where(eq(negotiations.listingId, l1.id));
  ok(
    "the losing negotiation is cancelled",
    after.filter((n) => n.status === "accepted").length === 1 &&
      after.filter((n) => n.status === "cancelled").length === 1,
    after.map((n) => `${n.alias}:${n.status}`).join(","),
  );
  await rejects("cannot offer on a traded card", () =>
    makeOffer({ userId: laura, slug, listingId: l1.id, cards: ["1"] }),
  );

  // --- withdrawals
  const l2 = await newListing(laura, "102");
  await makeOffer({ userId: ana, slug, listingId: l2.id, cards: ["3"] });
  await rejects("non-owner cannot withdraw a card", () => withdrawListing(ana, l2.id), "no es tuya");
  await withdrawListing(laura, l2.id);
  const n3 = await openNeg(l2.id, ana);
  ok("withdrawing a card cancels its open offers", n3 === undefined);
  await rejects("cannot withdraw twice", () => withdrawListing(laura, l2.id));

  const l3 = await newListing(laura, "103");
  await makeOffer({ userId: ana, slug, listingId: l3.id, cards: ["3"] });
  const n4 = await openNeg(l3.id, ana);
  await withdrawFromNegotiation(ana, n4.id);
  await rejects("closed negotiation cannot be accepted", () => acceptOffer(laura, n4.id), "cerrada");
  await rejects("invalid ids are business errors", () => acceptOffer(laura, "not-a-uuid"));

  // --- separate offers: one per card
  const l5 = await newListing(laura, "105");
  const made = await makeSeparateOffers({ userId: ana, slug, listingId: l5.id, cards: ["6", "7", "7"] });
  const sepNegs = (await db.select().from(negotiations).where(eq(negotiations.listingId, l5.id)))
    .filter((n) => n.status === "open");
  ok(
    "separate offers: one open offer per distinct card",
    made === 2 && sepNegs.length === 2 && new Set(sepNegs.map((n) => n.alias)).size === 2,
    `${made} made, aliases ${sepNegs.map((n) => n.alias).join(",")}`,
  );
  const again = await makeSeparateOffers({ userId: ana, slug, listingId: l5.id, cards: ["6", "8"] });
  ok("separate offers skip cards you already offer alone", again === 1);
  await rejects(
    "separate offers with nothing new are refused",
    () => makeSeparateOffers({ userId: ana, slug, listingId: l5.id, cards: ["6", "7"] }),
    "por separado",
  );
  await rejects("separate offers on your own card are refused", () =>
    makeSeparateOffers({ userId: laura, slug, listingId: l5.id, cards: ["6"] }),
  );
  await acceptOffer(laura, sepNegs[0].id);
  const sepAfter = await db.select().from(negotiations).where(eq(negotiations.listingId, l5.id));
  ok(
    "accepting one separate offer cancels the others",
    sepAfter.filter((n) => n.status === "accepted").length === 1 &&
      sepAfter.filter((n) => n.status === "open").length === 0,
    sepAfter.map((n) => `${n.alias}:${n.status}`).join(","),
  );

  // --- offers expire after a week without movement
  const DAY = 24 * 60 * 60 * 1000;
  const backdate = async (negotiationId: string, seq: number, days: number) => {
    await db
      .update(proposals)
      .set({ createdAt: new Date(Date.now() - days * DAY) })
      .where(and(eq(proposals.negotiationId, negotiationId), eq(proposals.seq, seq)));
  };
  const l6 = await newListing(laura, "106");
  await makeOffer({ userId: ana, slug, listingId: l6.id, cards: ["6"] });
  const old = await openNeg(l6.id, ana);
  await makeOffer({ userId: marcos, slug, listingId: l6.id, cards: ["7"] });
  const counteredNeg = await openNeg(l6.id, marcos);
  await counterOffer({ userId: laura, slug, negotiationId: counteredNeg.id, cards: ["7", "8"] });
  await backdate(old.id, 1, 8);
  await backdate(counteredNeg.id, 1, 10);
  await backdate(counteredNeg.id, 2, 3);
  await rejects("an offer a week old cannot be accepted", () => acceptOffer(laura, old.id), "caducado");
  await rejects(
    "an offer a week old cannot be countered",
    () => counterOffer({ userId: laura, slug, negotiationId: old.id, cards: ["9"] }),
    "caducado",
  );
  const view = await getListing(l6.id, col.id, laura);
  ok(
    "a stale offer no longer shows on the card",
    view?.negotiations.length === 1 && view.negotiations[0].id === counteredNeg.id,
    view?.negotiations.map((n) => n.alias).join(","),
  );
  const expiresIn = (view?.negotiations[0].expiresAt.getTime() ?? 0) - Date.now();
  ok("a counter restarts the week", expiresIn > 3.9 * DAY && expiresIn < 4.1 * DAY);
  const expiredCount = await expireStaleOffers();
  const [oldAfter] = await db.select().from(negotiations).where(eq(negotiations.id, old.id));
  const [counteredAfter] = await db.select().from(negotiations).where(eq(negotiations.id, counteredNeg.id));
  ok(
    "the job expires stale offers only",
    expiredCount >= 1 && oldAfter.status === "expired" && oldAfter.closedAt !== null && counteredAfter.status === "open",
    `${expiredCount} expired, old ${oldAfter.status}, countered ${counteredAfter.status}`,
  );
  const [expiredEvent] = await db
    .select()
    .from(events)
    .where(and(eq(events.type, "negotiation.expired"), sql`${events.payload}->>'negotiationId' = ${old.id}`));
  const notices = expiredEvent ? await notificationsFor(db, expiredEvent) : [];
  ok(
    "the offerer hears that the offer expired",
    notices.length === 1 &&
      notices[0].userId === ana &&
      notices[0].kind === "offer.closed" &&
      notices[0].reason === "expired",
    JSON.stringify(notices.map((n) => n.kind)),
  );
  ok(
    "the expiry notice reads well",
    notices[0] ? renderMessage(notices[0]).body.includes("caducado") : false,
    notices[0] ? renderMessage(notices[0]).body : "",
  );
  // A counter nobody answered: the owner who was waiting is told.
  await backdate(counteredNeg.id, 2, 8);
  await expireStaleOffers();
  const [counterEvent] = await db
    .select()
    .from(events)
    .where(and(eq(events.type, "negotiation.expired"), sql`${events.payload}->>'negotiationId' = ${counteredNeg.id}`));
  const ownerNotices = counterEvent ? await notificationsFor(db, counterEvent) : [];
  ok(
    "an unanswered counter tells the owner",
    ownerNotices.length === 1 && ownerNotices[0].userId === laura,
    JSON.stringify(ownerNotices.map((n) => n.userId === laura)),
  );

  // --- trade window (weekends in Madrid for this collection). The local
  // stack turns windows off; these checks turn it back on.
  process.env.NEXT_PUBLIC_TRADE_WINDOW = "on";
  const at = (iso: string) => tradeWindowState(collectionTradeWindow(slug), new Date(iso));
  const isOpen = (iso: string) => {
    const s = at(iso);
    return s.enabled && s.open;
  };
  ok("window is closed on Friday 23:59", !isOpen("2026-12-04T22:59:00Z"));
  ok("window opens on Saturday 00:00", isOpen("2026-12-04T23:00:00Z"));
  ok("window is open on Sunday 23:59", isOpen("2026-12-06T22:59:00Z"));
  ok("window closes on Monday 00:00", !isOpen("2026-12-06T23:00:00Z"));
  ok("window follows summer time", isOpen("2027-03-27T23:30:00Z") && !isOpen("2027-03-26T22:30:00Z"));
  const monday = at("2026-12-07T10:00:00Z");
  ok(
    "a closed window says when it opens",
    monday.enabled && !monday.open && monday.next === "sat 00:00",
  );
  const saturday = at("2026-12-05T10:00:00Z");
  ok("an open window says when it closes", saturday.enabled && saturday.open && saturday.next === "sun 23:59");
  ok(
    "a collection without a window is always open",
    !tradeWindowState(undefined, new Date("2026-12-07T10:00:00Z")).enabled,
  );

  const l4 = await newListing(laura, "104");
  await makeOffer({ userId: ana, slug, listingId: l4.id, cards: ["4"] });
  const n5 = await openNeg(l4.id, ana);
  const WEEKDAY = new Date("2026-12-07T10:00:00Z");
  await rejects("accepting on a weekday is refused", () => acceptOffer(laura, n5.id, WEEKDAY), "ventana");
  await counterOffer({ userId: laura, slug, negotiationId: n5.id, cards: ["4", "5"] });
  const countered = await openNeg(l4.id, ana);
  ok("countering works outside the window", countered?.turn === "offerer");
  const SATURDAY = new Date("2026-12-05T11:00:00Z");
  const tradeId = await acceptOffer(ana, n5.id, SATURDAY);
  ok("accepting works inside the window", typeof tradeId === "string");

  // --- a second collection (Great Age of Pirates) without a trade window
  const gaop = "great-age-of-pirates";
  const [gcol] = await db.select().from(collections).where(eq(collections.slug, gaop));
  ok("the new collection exists", gcol !== undefined);
  await publishListings({ userId: laura, collectionId: gcol.id, slug: gaop, code: "0201", copies: 1 });
  const gl = (await db.select().from(listings).where(eq(listings.collectionId, gcol.id)))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  ok("a new-collection code is normalized and published", gl?.cardCode === "201", gl?.cardCode);
  await rejects("an Egghead special does not exist in the new collection", () =>
    publishListings({ userId: laura, collectionId: gcol.id, slug: gaop, code: "F3", copies: 1 }),
  );
  await rejects("inserts and parallels are not in the new collection", () =>
    publishListings({ userId: laura, collectionId: gcol.id, slug: gaop, code: "C12", copies: 1 }),
  );
  await rejects("a new-collection code does not exist in Egghead", () =>
    publishListings({ userId: laura, collectionId: col.id, slug, code: "250", copies: 1 }),
  );
  await makeOffer({ userId: ana, slug: gaop, listingId: gl.id, cards: ["12", "250"] });
  const gn = await openNeg(gl.id, ana);
  const gTrade = await acceptOffer(laura, gn.id, WEEKDAY);
  ok("the new collection accepts trades on a weekday", typeof gTrade === "string");
  process.env.NEXT_PUBLIC_TRADE_WINDOW = "off";

  console.log(failures === 0 ? "\nAll checks passed" : `\n${failures} check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
