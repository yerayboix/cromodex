/**
 * Checks of src/server/album.ts against the LOCAL Supabase stack.
 * Run: npm run local:check. Uses Ana and Marcos from the local seed and
 * clears their album first; never touches the cloud project.
 */
import { and, eq } from "drizzle-orm";

import { getDb } from "../src/db";
import { albumEntries, collections, profiles } from "../src/db/schema";
import { addPack, getAlbum, setCopies } from "../src/server/album";
import { TradeError } from "../src/server/errors";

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
  for (const user of [ana, marcos]) {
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

  console.log(failures === 0 ? "\nAll album checks passed." : `\n${failures} album check(s) failed.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
