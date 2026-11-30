/**
 * Checks of src/server/album.ts against the LOCAL Supabase stack.
 * Run: npm run local:check. Uses Ana, Marcos and Laura from the local seed
 * and clears their albums first; never touches the cloud project.
 */
import { and, eq } from "drizzle-orm";

import { getDb } from "../src/db";
import { albumEntries, collections, listings, negotiations, profiles } from "../src/db/schema";
import {
  type AlbumChange,
  addPack,
  getAlbum,
  getAlbumTradeChanges,
  setCopies,
} from "../src/server/album";
import { TradeError } from "../src/server/errors";
import { getMyClosedTrades, getTrade } from "../src/server/queries";
import {
  acceptOffer,
  makeOffer,
  publishListings,
  setTradeExchanged,
} from "../src/server/trading";

const url = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error("Refusing to run against a non-local database");
}

// A Saturday noon in Madrid: inside the weekend trade window.
const OPEN = new Date("2026-12-05T11:00:00Z");

const slug = "rumbo-a-egghead";
let failures = 0;

function ok(name: string, cond: boolean, detail = "") {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function rejects(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, "did not throw");
  } catch (e) {
    ok(name, e instanceof TradeError, e instanceof Error ? e.message : String(e));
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
  for (const user of [ana, marcos, laura]) {
    await db
      .delete(albumEntries)
      .where(and(eq(albumEntries.userId, user), eq(albumEntries.collectionId, col.id)));
  }

  ok("a new album is empty", Object.keys(await getAlbum(ana, col.id)).length === 0);

  await addPack(ana, col.id, slug, ["7", "077", "f12", "7", "150"]);
  let album = await getAlbum(ana, col.id);
  ok("a pack normalizes codes", album["77"] === 1 && album.F12 === 1 && album["150"] === 1);
  ok("a repeat in the same pack adds two copies", album["7"] === 2, `7 → ${album["7"]}`);

  await addPack(ana, col.id, slug, ["7", "1"]);
  album = await getAlbum(ana, col.id);
  ok("a second pack adds to what you had", album["7"] === 3 && album["1"] === 1);

  await rejects("a pack with an unknown code is rejected", () =>
    addPack(ana, col.id, slug, ["2", "F28"]),
  );
  album = await getAlbum(ana, col.id);
  ok("a rejected pack saves nothing", album["2"] === undefined);
  await rejects("an empty pack is rejected", () => addPack(ana, col.id, slug, []));
  await rejects("more than 10 cards at once is rejected", () =>
    addPack(ana, col.id, slug, Array.from({ length: 11 }, (_, i) => String(i + 1))),
  );

  await setCopies(ana, col.id, slug, "7", 1);
  ok("copies can be set", (await getAlbum(ana, col.id))["7"] === 1);
  await setCopies(ana, col.id, slug, "33", 2);
  ok("setting copies of a missing card adds it", (await getAlbum(ana, col.id))["33"] === 2);
  await setCopies(ana, col.id, slug, "7", 0);
  ok("0 copies takes the card out", (await getAlbum(ana, col.id))["7"] === undefined);
  await rejects("negative copies are rejected", () => setCopies(ana, col.id, slug, "1", -1));
  await rejects("100 copies are rejected", () => setCopies(ana, col.id, slug, "1", 100));
  await rejects("fractional copies are rejected", () => setCopies(ana, col.id, slug, "1", 1.5));
  await rejects("copies of an unknown code are rejected", () =>
    setCopies(ana, col.id, slug, "999", 1),
  );

  await setCopies(ana, col.id, slug, "1", 99);
  await addPack(ana, col.id, slug, ["1"]);
  ok("copies stop at 99", (await getAlbum(ana, col.id))["1"] === 99);

  ok("albums are private to each member", Object.keys(await getAlbum(marcos, col.id)).length === 0);
  await addPack(marcos, col.id, slug, ["77"]);
  ok(
    "another member's pack does not change yours",
    (await getAlbum(ana, col.id))["77"] === 1 && (await getAlbum(marcos, col.id))["77"] === 1,
  );

  // --- accepted trades adjust both albums
  const publish = async (owner: string, code: string) => {
    await publishListings({ userId: owner, collectionId: col.id, slug, code, copies: 1 });
    const all = await db.select().from(listings).where(eq(listings.ownerId, owner));
    return all.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  };
  const offer = async (listingId: string, offerer: string, cards: string[]) => {
    await makeOffer({ userId: offerer, slug, listingId, cards });
    const rows = await db.select().from(negotiations).where(eq(negotiations.listingId, listingId));
    return rows.find((n) => n.offererId === offerer && n.status === "open")!;
  };
  const has = (changes: AlbumChange[] | null, code: string, before: number, after: number) =>
    !!changes?.some((c) => c.code === code && c.before === before && c.after === after);

  for (const user of [ana, marcos]) {
    await db
      .delete(albumEntries)
      .where(and(eq(albumEntries.userId, user), eq(albumEntries.collectionId, col.id)));
  }
  await setCopies(ana, col.id, slug, "120", 3);
  await setCopies(ana, col.id, slug, "7", 1);
  await setCopies(marcos, col.id, slug, "7", 2);
  await setCopies(marcos, col.id, slug, "45", 1);

  // Ana gives her 120; Marcos gives 7 and 45.
  const l1 = await publish(ana, "120");
  const n1 = await offer(l1.id, marcos, ["7", "45"]);
  const t1 = await acceptOffer(ana, n1.id, OPEN);
  const anaAfter = await getAlbum(ana, col.id);
  const marcosAfter = await getAlbum(marcos, col.id);
  ok("the owner loses one copy of the card given", anaAfter["120"] === 2, `120 → ${anaAfter["120"]}`);
  ok("the owner gains a copy of a card they had", anaAfter["7"] === 2, `7 → ${anaAfter["7"]}`);
  ok("a card received that was missing enters the album", anaAfter["45"] === 1);
  ok("the offerer loses one copy of a repeat given", marcosAfter["7"] === 1, `7 → ${marcosAfter["7"]}`);
  ok("giving your only copy keeps it at 1", marcosAfter["45"] === 1, `45 → ${marcosAfter["45"]}`);
  ok("the offerer receives the listed card", marcosAfter["120"] === 1);

  const anaChanges = await getAlbumTradeChanges(t1, ana);
  ok(
    "the owner's changes are recorded",
    has(anaChanges, "120", 3, 2) && has(anaChanges, "7", 1, 2) && has(anaChanges, "45", 0, 1),
    JSON.stringify(anaChanges),
  );
  const marcosChanges = await getAlbumTradeChanges(t1, marcos);
  ok(
    "an unchanged card is not listed",
    has(marcosChanges, "7", 2, 1) && !marcosChanges?.some((c) => c.code === "45"),
    JSON.stringify(marcosChanges),
  );
  ok("someone outside the trade has no changes", (await getAlbumTradeChanges(t1, laura)) === null);

  // Laura has no album: her trade leaves it empty, Ana's still changes.
  const l2 = await publish(laura, "130");
  const n2 = await offer(l2.id, ana, ["7"]);
  const t2 = await acceptOffer(laura, n2.id, OPEN);
  ok("a member without an album is left alone", Object.keys(await getAlbum(laura, col.id)).length === 0);
  ok("nothing is recorded for them", (await getAlbumTradeChanges(t2, laura)) === null);
  const ana2 = await getAlbum(ana, col.id);
  ok("the other side still updates", ana2["7"] === 1 && ana2["130"] === 1);

  // --- marking that the cards were handed over
  ok("a new trade is not handed over yet", (await getTrade(t1, col.id, ana))?.exchangedAt === null);
  await setTradeExchanged(marcos, t1, true);
  let seen = await getTrade(t1, col.id, ana);
  ok(
    "either member can mark it, and the other sees who",
    seen?.exchangedAt instanceof Date && seen.exchangedBy === "offerer",
  );
  await rejects("someone outside the trade cannot mark it", () =>
    setTradeExchanged(laura, t1, true),
  );
  await setTradeExchanged(ana, t1, false);
  seen = await getTrade(t1, col.id, marcos);
  ok("either member can undo it", seen?.exchangedAt === null && seen.exchangedBy === null);
  await rejects("a malformed trade id is rejected", () => setTradeExchanged(ana, "nope", true));
  const mine = await getMyClosedTrades(col.id, ana);
  ok(
    "closed trades list only your own",
    mine.some((t) => t.id === t1) && mine.some((t) => t.id === t2) && mine.every((t) => t.myRole !== null),
  );
  ok(
    "no user ids leak in closed trades",
    !JSON.stringify(mine).includes(marcos) && !JSON.stringify(mine).includes(laura),
  );

  console.log(failures === 0 ? "\nAll album checks passed." : `\n${failures} album check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
