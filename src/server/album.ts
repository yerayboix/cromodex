import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { albumEntries } from "@/db/schema";
import { isValidCardCode, normalizeCardCode } from "@/lib/collections";

import { TradeError } from "./errors";

/*
 * A member's private album: which cards they own and how many copies.
 * Every query filters by the caller's own user id; nothing here is ever
 * read on behalf of someone else, and trades never change it.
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
