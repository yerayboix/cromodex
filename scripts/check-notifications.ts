/**
 * Notification rules and dispatch against the LOCAL Supabase stack, with the
 * console channel. Run: npm run local:check. Never touches the cloud project.
 */
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";

import { getDb } from "../src/db";
import {
  albumEntries,
  collections,
  events,
  listings,
  negotiations,
  notificationDeliveries,
  notificationPreferences,
  profiles,
} from "../src/db/schema";
import { deliver, fanOut, isQuietHours } from "../src/server/notifications/dispatch";
import { WINDOW_OPENED, recordWindowOpenings } from "../src/server/notifications/windows";
import {
  acceptOffer,
  counterOffer,
  makeOffer,
  publishListings,
  rejectOffer,
} from "../src/server/trading";
import { setCopies } from "../src/server/album";
import { addWanted, removeWanted } from "../src/server/wanted";

const url = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error("Refusing to run against a non-local database");
}

// A Saturday noon in Madrid: inside the weekend trade window.
const OPEN = new Date("2026-12-05T11:00:00Z");
process.env.NOTIFICATIONS_CONSOLE = "1";
// Keep the console quiet: the check reads the deliveries table instead.
console.info = () => {};

const slug = "rumbo-a-egghead";
let failures = 0;
function ok(name: string, cond: boolean, detail = "") {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function main() {
  const db = getDb();
  const [col] = await db.select().from(collections).where(eq(collections.slug, slug));
  const users = await db.select().from(profiles);
  const user = (name: string) => users.find((u) => u.displayName.startsWith(name))!;
  const ana = user("Ana").id;
  const marcos = user("Marcos").id;
  const laura = user("Laura").id;
  const names = users.map((u) => u.displayName).filter((n) => n.length > 2);

  // Start clean: earlier events and deliveries are not part of this run;
  // everyone opted in.
  // Other checks can leave more than one fan-out batch of events behind.
  while ((await db.select({ id: events.id }).from(events).where(isNull(events.dispatchedAt)).limit(1)).length > 0) {
    await fanOut();
  }
  while ((await deliver()) > 0);
  await db.delete(notificationPreferences).where(inArray(notificationPreferences.userId, [ana, marcos, laura]));
  // Albums left by other checks would free listings on accept: start without.
  await db.delete(albumEntries).where(inArray(albumEntries.userId, [ana, marcos, laura]));
  const start = new Date();

  const latestListing = async (owner: string) => {
    const rows = await db.select().from(listings).where(eq(listings.ownerId, owner));
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  };
  const openNeg = async (listingId: string, offerer: string) => {
    const rows = await db.select().from(negotiations).where(eq(negotiations.listingId, listingId));
    return rows.filter((n) => n.offererId === offerer && n.status === "open").at(-1)!;
  };
  /** Deliveries of this run, as "who:kind". */
  const sent = async () => {
    await fanOut();
    const rows = await db
      .select({
        id: notificationDeliveries.id,
        userId: notificationDeliveries.userId,
        kind: notificationDeliveries.kind,
        message: notificationDeliveries.message,
      })
      .from(notificationDeliveries)
      .innerJoin(events, eq(events.id, notificationDeliveries.eventId))
      .where(and(gte(events.createdAt, start), eq(notificationDeliveries.channel, "console")));
    return rows;
  };
  const who = (id: string) => (id === ana ? "ana" : id === marcos ? "marcos" : id === laura ? "laura" : "other");
  /** Deliveries created after the snapshot `before` (a set of ids). */
  const since = async (before: Set<string>) =>
    (await sent())
      .filter((r) => !before.has(r.id))
      .map((r) => `${who(r.userId)}:${r.kind}`)
      .sort();
  const snapshot = async () => new Set((await sent()).map((r) => r.id));

  // --- wanted
  await addWanted(marcos, col.id, slug, "F27");
  await addWanted(laura, col.id, slug, "F27");
  await addWanted(ana, col.id, slug, "F27");
  let n = await snapshot();
  await publishListings({ userId: ana, collectionId: col.id, slug, code: "F27", copies: 1 });
  const l = await latestListing(ana);
  ok(
    "a wanted card reaches those who want it, never the publisher",
    JSON.stringify(await since(n)) === JSON.stringify(["laura:wanted.available", "marcos:wanted.available"]),
    (await since(n)).join(","),
  );

  // --- offer and counters
  n = await snapshot();
  await makeOffer({ userId: marcos, slug, listingId: l.id, cards: ["1"] });
  ok("an offer notifies the owner only", (await since(n)).join() === "ana:offer.received", (await since(n)).join());

  const neg = await openNeg(l.id, marcos);
  n = await snapshot();
  await counterOffer({ userId: ana, slug, negotiationId: neg.id, cards: ["1", "2"] });
  ok("the owner's counter notifies the offerer", (await since(n)).join() === "marcos:counter.received", (await since(n)).join());

  n = await snapshot();
  await counterOffer({ userId: marcos, slug, negotiationId: neg.id, cards: ["1", "3"] });
  ok("the offerer's counter notifies the owner", (await since(n)).join() === "ana:counter.received", (await since(n)).join());

  // --- accept: the other offer is cancelled
  await makeOffer({ userId: laura, slug, listingId: l.id, cards: ["4"] });
  n = await snapshot();
  await acceptOffer(ana, neg.id, OPEN);
  // Other checks leave albums behind, so a listing may also be released
  // (its own notice, checked below): leave those out here.
  const afterAccept = (await since(n)).filter((s) => !s.endsWith(":listing.released"));
  ok(
    "accepting tells the offerer and closes the other offer",
    JSON.stringify(afterAccept) === JSON.stringify(["laura:offer.closed", "marcos:trade.done"]),
    afterAccept.join(","),
  );

  // --- rejection
  await publishListings({ userId: laura, collectionId: col.id, slug, code: "5", copies: 1 });
  const l2 = await latestListing(laura);
  await makeOffer({ userId: ana, slug, listingId: l2.id, cards: ["6"] });
  n = await snapshot();
  await rejectOffer(laura, (await openNeg(l2.id, ana)).id);
  ok("a rejection notifies the offerer", (await since(n)).join() === "ana:offer.closed", (await since(n)).join());

  // --- preferences
  await db.insert(notificationPreferences).values({ userId: laura, topic: "wanted", enabled: false });
  n = await snapshot();
  await publishListings({ userId: ana, collectionId: col.id, slug, code: "F27", copies: 1 });
  ok("a member who switched off 'wanted' gets nothing", (await since(n)).join() === "marcos:wanted.available", (await since(n)).join());

  // --- anonymity: only "trade done" may carry a name
  const all = await sent();
  const leaks = all.filter((r) => r.kind !== "trade.done").filter((r) => names.some((name) => JSON.stringify(r.message).includes(name)));
  ok("no message except 'trade done' names anyone", leaks.length === 0, leaks.map((r) => r.kind).join(","));
  const done = all.find((r) => r.kind === "trade.done");
  ok("'trade done' names the other side", JSON.stringify(done?.message).includes("Ana"), (done?.message as { body?: string })?.body);

  // --- delivery: everything pending goes out; wanted notices merge per member
  let total = 0;
  for (let i = 0; i < 5; i++) total += await deliver();
  const left = await db
    .select({ id: notificationDeliveries.id })
    .from(notificationDeliveries)
    .innerJoin(events, eq(events.id, notificationDeliveries.eventId))
    .where(and(gte(events.createdAt, start), eq(notificationDeliveries.status, "pending")));
  ok("all deliveries were sent", left.length === 0 && total > 0, `sent ${total}, pending ${left.length}`);
  ok("two wanted notices to Marcos became one message", total === all.length - 1, `${all.length} deliveries, ${total} messages`);

  ok("quiet hours: 02:00 Madrid is silent", isQuietHours(new Date("2026-11-27T01:00:00Z")));
  ok("quiet hours: 12:00 Madrid makes sound", !isQuietHours(new Date("2026-11-27T11:00:00Z")));

  // --- a listing freed by someone else's accept tells its owner
  await setCopies(marcos, col.id, slug, "176", 2);
  await publishListings({ userId: marcos, collectionId: col.id, slug, code: "176", copies: 1 });
  await publishListings({ userId: laura, collectionId: col.id, slug, code: "177", copies: 1 });
  const lauras = await db.select().from(listings).where(and(eq(listings.ownerId, laura), eq(listings.cardCode, "177")));
  const l177 = lauras.sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
  await makeOffer({ userId: marcos, slug, listingId: l177.id, cards: ["176"] });
  const [o177] = await db
    .select()
    .from(negotiations)
    .where(and(eq(negotiations.listingId, l177.id), eq(negotiations.status, "open")));
  n = await snapshot();
  await acceptOffer(laura, o177.id, OPEN);
  ok(
    "the owner of a freed listing is told",
    (await since(n)).includes("marcos:listing.released"),
    (await since(n)).join(","),
  );
  while ((await deliver()) > 0);

  // --- trade window opening (Saturday 00:00 Madrid for this collection)
  await db
    .delete(events)
    .where(and(eq(events.type, WINDOW_OPENED), sql`${events.payload}->>'slug' = ${slug}`));
  const waitingListing = await (async () => {
    await publishListings({ userId: marcos, collectionId: col.id, slug, code: "150", copies: 1 });
    const mine = await db.select().from(listings).where(eq(listings.ownerId, marcos));
    return mine.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  })();
  await makeOffer({ userId: laura, slug, listingId: waitingListing.id, cards: ["151"] });
  await fanOut();
  while ((await deliver()) > 0);

  const weekday = new Date("2026-12-07T10:00:00Z");
  ok("no opening is recorded on a weekday", (await recordWindowOpenings(weekday)) === 0);
  const lateSunday = new Date("2026-12-06T19:00:00Z");
  ok("an old opening is not announced late", (await recordWindowOpenings(lateSunday)) === 0);
  const saturdayMorning = new Date("2026-12-05T07:00:00Z");
  ok("the opening is recorded once", (await recordWindowOpenings(saturdayMorning)) === 1);
  ok("and not twice", (await recordWindowOpenings(saturdayMorning)) === 0);
  const windowStart = new Date();
  await fanOut();
  const opened = await db
    .select()
    .from(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.kind, "window.opened"),
        gte(notificationDeliveries.createdAt, windowStart),
      ),
    );
  const forMarcos = opened.find((d) => d.userId === marcos);
  const body = (forMarcos?.message as { body?: string } | undefined)?.body ?? "";
  ok("whoever has offers waiting is told", !!forMarcos, body);
  ok("the message counts the offers waiting", /Tienes \d+ ofertas? que ya puedes aceptar/.test(body));
  ok(
    "nobody without offers waiting is told",
    opened.every((d) => d.userId === marcos || d.userId === ana || d.userId === laura),
  );
  while ((await deliver()) > 0);

  // Leave the wanted lists as they were.
  for (const u of [ana, marcos, laura]) await removeWanted(u, col.id, "F27");
  await db.delete(notificationPreferences).where(eq(notificationPreferences.userId, laura));

  console.log(failures === 0 ? "\nAll notification checks passed" : `\n${failures} notification check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
