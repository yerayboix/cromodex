import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { events } from "@/db/schema";
import { COLLECTIONS, collectionTradeWindow } from "@/lib/collections";
import { tradeWindowState } from "@/lib/trade-window";

/*
 * Trade windows opening. Nothing happens in the app when a window opens, so
 * the scheduled dispatch checks the clock and records one
 * "trade_window.opened" event per opening; the rules then tell whoever has
 * offers waiting for them. No table of its own: the event itself, keyed by
 * collection and opening, marks that an opening was already announced.
 */

export const WINDOW_OPENED = "trade_window.opened";

/** Past this, an opening is old news (say, the first run after a deploy). */
const ANNOUNCE_WITHIN_MINUTES = 12 * 60;

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

/** "2026-12-05" for `date` in `timeZone`. */
function localDay(date: Date, timeZone: string) {
  let f = dayFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dayFormatters.set(timeZone, f);
  }
  return f.format(date);
}

/**
 * Records an event for every window open at `now` that has not been
 * announced yet. Safe to run concurrently. Returns how many it recorded.
 */
export async function recordWindowOpenings(now: Date = new Date()): Promise<number> {
  let recorded = 0;
  for (const slug of Object.keys(COLLECTIONS)) {
    const window = collectionTradeWindow(slug);
    const state = tradeWindowState(window, now);
    if (!window || !state.enabled || !state.open || !state.opened) continue;
    if (state.opened.minutesAgo > ANNOUNCE_WITHIN_MINUTES) continue;
    const openedAt = new Date(now.getTime() - state.opened.minutesAgo * 60_000);
    // One key per opening: the collection, the day it opened and the slot.
    const key = `${slug}@${localDay(openedAt, window.timeZone)} ${state.opened.from}`;

    const inserted = await getDb().transaction(async (tx) => {
      // Two dispatches at once must not both announce the same opening.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${WINDOW_OPENED}))`);
      const [seen] = await tx
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.type, WINDOW_OPENED), sql`${events.payload}->>'key' = ${key}`))
        .limit(1);
      if (seen) return 0;
      await tx.insert(events).values({ type: WINDOW_OPENED, payload: { key, slug } });
      return 1;
    });
    recorded += inserted;
  }
  return recorded;
}
