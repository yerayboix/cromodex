import "server-only";

import { sql } from "drizzle-orm";

import { negotiations, proposals } from "@/db/schema";
import { staleBefore } from "@/lib/offer-expiry";

/** When the latest proposal of each negotiation was made. */
export const lastProposalAt = sql<Date>`(select max(${proposals.createdAt}) from ${proposals} where ${proposals.negotiationId} = ${negotiations.id})`;

/**
 * Open negotiations still inside their week. Reads use it so an offer the
 * scheduled job has not closed yet never shows up past its expiry.
 */
export function notStale(now: Date = new Date()) {
  return sql`${lastProposalAt} >= ${staleBefore(now).toISOString()}`;
}

/** Open negotiations past their week, for the scheduled job. */
export function stale(now: Date = new Date()) {
  return sql`${lastProposalAt} < ${staleBefore(now).toISOString()}`;
}
