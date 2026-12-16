/**
 * Checks of src/server/album.ts against the LOCAL Supabase stack.
 * Run: npm run local:check. Uses Ana, Marcos and Laura from the local seed
 * and clears their albums first; never touches the cloud project.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { getDb } from "../src/db";
import { albumEntries, collections, listings, negotiations, profiles, trades } from "../src/db/schema";
import {
  type AlbumChange,
  addPack,
  getAlbum,
  getAlbumTradeChanges,
  setCopies,
} from "../src/server/album";
import { TradeError } from "../src/server/errors";
import { getCardStock, getMyClosedTrades, getTrade } from "../src/server/queries";
import {
  acceptOffer,
  cancelTrade,
  makeOffer,
  previewAccept,
  publishAllRepeats,
  publishListings,
  setTradeExchanged,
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
  // Earlier runs and other checks leave trades waiting for their hand-over:
  // close them so the commitments below start from zero.
  await db
    .update(trades)
    .set({ cancelledAt: new Date(), cancelledBy: sql`${trades.ownerId}` })
    .where(and(isNull(trades.exchangedAt), isNull(trades.cancelledAt)));
  await setCopies(ana, col.id, slug, "120", 3);
  await setCopies(ana, col.id, slug, "7", 1);
  await setCopies(marcos, col.id, slug, "7", 2);
  await setCopies(marcos, col.id, slug, "45", 1);

  // Ana gives her 120; Marcos gives 7 and 45.
  const l1 = await publish(ana, "120");
  const n1 = await offer(l1.id, marcos, ["7", "45"]);
  const t1 = await acceptOffer(ana, n1.id);
  const anaAccepted = await getAlbum(ana, col.id);
  ok(
    "accepting does not touch the albums yet",
    anaAccepted["120"] === 3 && anaAccepted["7"] === 1 && anaAccepted["45"] === undefined,
  );
  const anaStock = await getCardStock(col.id, ana);
  const marcosStock = await getCardStock(col.id, marcos);
  ok(
    "the cards given are committed and the ones received on the way",
    anaStock["120"]?.committed === 1 &&
      anaStock["45"]?.incoming === 1 &&
      marcosStock["7"]?.committed === 1 &&
      marcosStock["120"]?.incoming === 1,
  );

  await setTradeExchanged(marcos, t1, true);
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
  ok(
    "handed over, nothing is committed any more",
    (await getCardStock(col.id, ana))["120"]?.committed === 0,
  );

  // --- marking and unmarking the hand-over
  let seen = await getTrade(t1, col.id, ana);
  ok(
    "either member can mark it, and the other sees who",
    seen?.exchangedAt instanceof Date && seen.exchangedBy === "offerer",
  );
  await rejects("someone outside the trade cannot mark it", () =>
    setTradeExchanged(laura, t1, true),
  );
  await setCopies(ana, col.id, slug, "45", 3); // typed by hand meanwhile
  await setTradeExchanged(ana, t1, false);
  seen = await getTrade(t1, col.id, marcos);
  ok("either member can undo it", seen?.exchangedAt === null && seen.exchangedBy === null);
  const anaUndone = await getAlbum(ana, col.id);
  const marcosUndone = await getAlbum(marcos, col.id);
  ok(
    "undoing puts the albums back",
    anaUndone["120"] === 3 && anaUndone["7"] === 1 && marcosUndone["7"] === 2 && marcosUndone["120"] === undefined,
    JSON.stringify({ anaUndone, marcosUndone }),
  );
  ok("undoing keeps what was typed by hand since", anaUndone["45"] === 2, `45 → ${anaUndone["45"]}`);
  ok("undoing forgets the record", (await getAlbumTradeChanges(t1, ana)) === null);
  await rejects("a malformed trade id is rejected", () => setTradeExchanged(ana, "nope", true));
  await setTradeExchanged(ana, t1, true);

  // Laura has no album: her trade leaves it empty, Ana's still changes.
  const l2 = await publish(laura, "130");
  const n2 = await offer(l2.id, ana, ["7"]);
  const t2 = await acceptOffer(laura, n2.id);
  await setTradeExchanged(laura, t2, true);
  ok("a member without an album is left alone", Object.keys(await getAlbum(laura, col.id)).length === 0);
  ok("nothing is recorded for them", (await getAlbumTradeChanges(t2, laura)) === null);
  const ana2 = await getAlbum(ana, col.id);
  ok("the other side still updates", ana2["7"] === 1 && ana2["130"] === 1);

  // --- cancelling before the hand-over
  const l3 = await publish(ana, "140");
  const n3 = await offer(l3.id, marcos, ["7"]);
  const t3 = await acceptOffer(ana, n3.id);
  const before3 = JSON.stringify(await getAlbum(ana, col.id));
  await rejects("someone outside the trade cannot cancel it", () => cancelTrade(laura, t3));
  await rejects("a handed-over trade cannot be cancelled", () => cancelTrade(ana, t1));
  await cancelTrade(marcos, t3);
  const cancelled = await getTrade(t3, col.id, ana);
  ok(
    "either member can cancel, and the other sees who",
    cancelled?.cancelledAt instanceof Date && cancelled.cancelledBy === "offerer",
  );
  const back = await db
    .select()
    .from(listings)
    .where(and(eq(listings.ownerId, ana), eq(listings.cardCode, "140"), eq(listings.status, "active")));
  ok("the owner's card is back on the table", back.some((b) => b.id !== l3.id && b.createdAt >= l3.createdAt));
  ok("cancelling leaves the albums alone", JSON.stringify(await getAlbum(ana, col.id)) === before3);
  ok(
    "a cancelled trade commits nothing",
    ((await getCardStock(col.id, ana))["140"]?.committed ?? 0) === 0,
  );
  await rejects("a cancelled trade cannot be handed over", () => setTradeExchanged(ana, t3, true));
  await rejects("a cancelled trade cannot be cancelled again", () => cancelTrade(ana, t3));
  const mine = await getMyClosedTrades(col.id, ana);
  ok(
    "closed trades list only your own",
    mine.some((t) => t.id === t1) && mine.some((t) => t.id === t2) && mine.every((t) => t.myRole !== null),
  );
  ok(
    "no user ids leak in closed trades",
    !JSON.stringify(mine).includes(marcos) && !JSON.stringify(mine).includes(laura),
  );

  // --- accepting frees what you can no longer give
  const status = async (listingId: string) =>
    (await db.select().from(listings).where(eq(listings.id, listingId)))[0]?.status;
  const negStatus = async (negotiationId: string) =>
    (await db.select().from(negotiations).where(eq(negotiations.id, negotiationId)))[0]?.status;
  // Start from a clean table for the codes used here.
  await db
    .update(listings)
    .set({ status: "withdrawn" })
    .where(
      and(
        eq(listings.status, "active"),
        sql`${listings.cardCode} in ('125','126','127','128','129','130','170','171','172','173','174','175','176')`,
      ),
    );

  // Your example: 2 of the 125 (one pasted), one offered and one on the table.
  await setCopies(ana, col.id, slug, "125", 2);
  const ana125 = await publish(ana, "125");
  const m170 = await publish(marcos, "170");
  const o170 = await offer(m170.id, ana, ["125"]);
  await acceptOffer(marcos, o170.id);
  ok("your last free copy given: its listing leaves the table", (await status(ana125.id)) === "withdrawn");

  // With 3 copies one repeat is still free: the listing stays.
  await setCopies(ana, col.id, slug, "126", 3);
  const ana126 = await publish(ana, "126");
  const m171 = await publish(marcos, "171");
  const o171 = await offer(m171.id, ana, ["126"]);
  await acceptOffer(marcos, o171.id);
  ok("a copy still free keeps its listing", (await status(ana126.id)) === "active");

  // The other way round: your listing goes, your offer giving the same card too.
  await setCopies(ana, col.id, slug, "127", 2);
  const ana127 = await publish(ana, "127");
  const m172 = await publish(marcos, "172");
  const o172 = await offer(m172.id, ana, ["127"]);
  const fromLaura = await offer(ana127.id, laura, ["5"]);
  const preview127 = await previewAccept(ana, fromLaura.id);
  ok(
    "the accept preview lists your offer that will be cancelled",
    preview127?.conflicts.some((c) => c.code === "172" && c.cards.includes("127")) === true,
  );
  await acceptOffer(ana, fromLaura.id);
  ok("giving your listed card cancels your offer giving it too", (await negStatus(o172.id)) === "cancelled");

  // Two copies listed but only one free: the other listing goes.
  await setCopies(ana, col.id, slug, "128", 2);
  const a = await publish(ana, "128");
  const b = await publish(ana, "128");
  const fromLaura128 = await offer(a.id, laura, ["6"]);
  const preview128 = await previewAccept(ana, fromLaura128.id);
  ok("the accept preview lists your listing that will leave", preview128?.released.includes("128") === true);
  await acceptOffer(ana, fromLaura128.id);
  ok("the extra listing of the same card leaves the table", (await status(b.id)) === "withdrawn");

  // Without an album nothing is known: listings stay, the old offer rule holds.
  const l129a = await publish(laura, "129");
  const l129b = await publish(laura, "129");
  const fromMarcos = await offer(l129a.id, marcos, ["7"]);
  await acceptOffer(laura, fromMarcos.id);
  ok("without an album your other listings stay", (await status(l129b.id)) === "active");
  const m174 = await publish(marcos, "174");
  const m175 = await publish(marcos, "175");
  const lo1 = await offer(m174.id, laura, ["130"]);
  const lo2 = await offer(m175.id, laura, ["130"]);
  await acceptOffer(marcos, lo1.id);
  ok("without an album your other offers giving the card are cancelled", (await negStatus(lo2.id)) === "cancelled");

  // --- publishing every repeat that is not on the table
  const pubCodes = ["160", "161", "162"];
  await db
    .update(listings)
    .set({ status: "withdrawn" })
    .where(
      and(
        eq(listings.ownerId, marcos),
        eq(listings.status, "active"),
        inArray(listings.cardCode, pubCodes),
      ),
    );
  await setCopies(marcos, col.id, slug, "160", 3);
  await setCopies(marcos, col.id, slug, "161", 2);
  await setCopies(marcos, col.id, slug, "162", 1);
  await publish(marcos, "161");
  const activeOf = async () =>
    (
      await db
        .select({ code: listings.cardCode })
        .from(listings)
        .where(
          and(
            eq(listings.ownerId, marcos),
            eq(listings.status, "active"),
            inArray(listings.cardCode, pubCodes),
          ),
        )
    ).map((l) => l.code);
  const beforeAll = await activeOf();
  const madeAll = await publishAllRepeats({ userId: marcos, collectionId: col.id });
  const afterAll = await activeOf();
  const n = (codes: string[], c: string) => codes.filter((x) => x === c).length;
  ok(
    "publish all puts every unlisted repeat on the table",
    n(afterAll, "160") === 2 && n(afterAll, "161") === 1 && n(afterAll, "162") === 0,
    `before ${beforeAll.join(",")} · after ${afterAll.join(",")} · made ${madeAll}`,
  );
  await rejects("publish all with nothing left is refused", () =>
    publishAllRepeats({ userId: marcos, collectionId: col.id }),
  );

  console.log(failures === 0 ? "\nAll album checks passed." : `\n${failures} album check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
