import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { albumEntries, albumTradeChanges } from "@/db/schema";
import { isValidCardCode, normalizeCardCode } from "@/lib/collections";

import { TradeError } from "./errors";

/*
 * A member's private album: which cards they own and how many copies.
 * Every query filters by the caller's own user id; nothing here is ever
 * read on behalf of someone else. Accepted trades adjust it
 * (applyTradeToAlbum); everything else is typed by the member.
 */

export const MAX_COPIES = 99;
/** Cards saved at once: one pack is 5, with slack for a double pack. */
export const MAX_PACK = 10;

/** Copies per card code; codes you do not own are absent. */
export async function getAlbum(
  userId: string,
  collectionId: string,
): Promise<Record<string, number>> {
  const rows = await getDb()
    .select({ code: albumEntries.cardCode, copies: albumEntries.copies })
    .from(albumEntries)
    .where(and(eq(albumEntries.userId, userId), eq(albumEntries.collectionId, collectionId)));
  return Object.fromEntries(rows.map((r) => [r.code, r.copies]));
}

/**
 * Codes in your album for the "La tienes / Te falta" marks, or null while
 * the album is empty (marking every card as missing would be noise).
 */
export async function getAlbumCodes(userId: string, collectionId: string) {
  const codes = Object.keys(await getAlbum(userId, collectionId));
  return codes.length > 0 ? codes : null;
}

function checkCode(slug: string, raw: string) {
  const code = normalizeCardCode(raw);
  if (!isValidCardCode(slug, code)) {
    throw new TradeError(`El ${code || "código"} no existe en esta colección.`);
  }
  return code;
}

const albumKey = [albumEntries.userId, albumEntries.collectionId, albumEntries.cardCode];

/** Adds one copy per code (a code listed twice adds two), all or nothing. */
export async function addPack(
  userId: string,
  collectionId: string,
  slug: string,
  rawCodes: string[],
) {
  if (rawCodes.length === 0) throw new TradeError("Añade al menos una carta.");
  if (rawCodes.length > MAX_PACK) {
    throw new TradeError(`Guarda como mucho ${MAX_PACK} cartas de una vez.`);
  }
  const counts = new Map<string, number>();
  for (const raw of rawCodes) {
    const code = checkCode(slug, raw);
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  await getDb()
    .insert(albumEntries)
    .values([...counts].map(([cardCode, copies]) => ({ userId, collectionId, cardCode, copies })))
    .onConflictDoUpdate({
      target: albumKey,
      set: { copies: sql`least(${albumEntries.copies} + excluded.copies, ${MAX_COPIES})` },
    });
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** One card's copies before and after a trade; 0 = not in the album. */
export type AlbumChange = { code: string; before: number; after: number };

/**
 * Applies an accepted trade to one member's album, inside the trade's
 * transaction: each card given takes one copy off (never below 1: the one
 * pasted in the album stays), each card received adds one (and enters the
 * album if it was missing). Members who have not started an album are left
 * alone. Records what changed for the "Trato hecho" screen.
 */
export async function applyTradeToAlbum(
  tx: Tx,
  args: {
    tradeId: string;
    userId: string;
    collectionId: string;
    give: string[];
    receive: string[];
  },
): Promise<AlbumChange[] | null> {
  const { tradeId, userId, collectionId, give, receive } = args;
  const mine = and(eq(albumEntries.userId, userId), eq(albumEntries.collectionId, collectionId));
  // Lock the member's album rows so two trades closing at once add up.
  const rows = await tx
    .select({ code: albumEntries.cardCode, copies: albumEntries.copies })
    .from(albumEntries)
    .where(mine)
    .for("update");
  if (rows.length === 0) return null;

  const before = new Map(rows.map((r) => [r.code, r.copies]));
  const after = new Map(before);
  for (const code of give) {
    const n = after.get(code);
    if (n !== undefined) after.set(code, Math.max(1, n - 1));
  }
  for (const code of receive) {
    after.set(code, Math.min((after.get(code) ?? 0) + 1, MAX_COPIES));
  }

  const changes: AlbumChange[] = [];
  for (const [code, n] of after) {
    const was = before.get(code) ?? 0;
    if (n === was) continue;
    changes.push({ code, before: was, after: n });
    await tx
      .insert(albumEntries)
      .values({ userId, collectionId, cardCode: code, copies: n })
      .onConflictDoUpdate({ target: albumKey, set: { copies: n } });
  }
  await tx.insert(albumTradeChanges).values({ tradeId, userId, changes });
  return changes;
}

/**
 * Undoes what a trade did to the albums (when its hand-over is unmarked):
 * applies each recorded change backwards as a difference, so copies typed
 * by hand since then are kept, and forgets the record.
 */
export async function revertTradeFromAlbums(tx: Tx, tradeId: string, collectionId: string) {
  const records = await tx
    .select()
    .from(albumTradeChanges)
    .where(eq(albumTradeChanges.tradeId, tradeId));
  for (const record of records) {
    const mine = and(
      eq(albumEntries.userId, record.userId),
      eq(albumEntries.collectionId, collectionId),
    );
    const rows = await tx
      .select({ code: albumEntries.cardCode, copies: albumEntries.copies })
      .from(albumEntries)
      .where(mine)
      .for("update");
    const current = new Map(rows.map((r) => [r.code, r.copies]));
    for (const change of record.changes as AlbumChange[]) {
      const next = Math.min((current.get(change.code) ?? 0) - (change.after - change.before), MAX_COPIES);
      if (next <= 0) {
        await tx.delete(albumEntries).where(and(mine, eq(albumEntries.cardCode, change.code)));
      } else {
        await tx
          .insert(albumEntries)
          .values({ userId: record.userId, collectionId, cardCode: change.code, copies: next })
          .onConflictDoUpdate({ target: albumKey, set: { copies: next } });
      }
    }
  }
  await tx.delete(albumTradeChanges).where(eq(albumTradeChanges.tradeId, tradeId));
}

/** What a trade changed in the viewer's own album, or null if nothing was recorded. */
export async function getAlbumTradeChanges(
  tradeId: string,
  userId: string,
): Promise<AlbumChange[] | null> {
  const [row] = await getDb()
    .select({ changes: albumTradeChanges.changes })
    .from(albumTradeChanges)
    .where(and(eq(albumTradeChanges.tradeId, tradeId), eq(albumTradeChanges.userId, userId)));
  return row ? (row.changes as AlbumChange[]) : null;
}

/** Sets how many copies you own; 0 takes the card out of the album. */
export async function setCopies(
  userId: string,
  collectionId: string,
  slug: string,
  rawCode: string,
  copies: number,
) {
  const code = checkCode(slug, rawCode);
  if (!Number.isInteger(copies) || copies < 0 || copies > MAX_COPIES) {
    throw new TradeError(`Las copias van de 0 a ${MAX_COPIES}.`);
  }
  const db = getDb();
  if (copies === 0) {
    await db
      .delete(albumEntries)
      .where(
        and(
          eq(albumEntries.userId, userId),
          eq(albumEntries.collectionId, collectionId),
          eq(albumEntries.cardCode, code),
        ),
      );
    return;
  }
  await db
    .insert(albumEntries)
    .values({ userId, collectionId, cardCode: code, copies })
    .onConflictDoUpdate({ target: albumKey, set: { copies } });
}
