/**
 * Offers expire after a week without movement: counted from the latest
 * proposal (the offer or the last counter), so every counter restarts it.
 * Pure module, for the server rules and the countdown in the UI.
 */

export const OFFER_TTL_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

/** When an offer whose last proposal is from `lastAt` expires. */
export function offerExpiresAt(lastAt: Date): Date {
  return new Date(lastAt.getTime() + OFFER_TTL_DAYS * DAY);
}

/** The latest proposal date an open offer may have at `now` and still live. */
export function staleBefore(now: Date): Date {
  return new Date(now.getTime() - OFFER_TTL_DAYS * DAY);
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}

/**
 * Countdown (UI copy): "Caduca en 3 días", "Caduca mañana", "Caduca en 5 h",
 * "Caduca en menos de 1 h", "Caducada". `soon` is true on the last day.
 */
export function expiryLabel(expiresAt: Date, now: Date): { text: string; soon: boolean } {
  const left = expiresAt.getTime() - now.getTime();
  if (left <= 0) return { text: "Caducada", soon: true };
  if (left < HOUR) return { text: "Caduca en menos de 1 h", soon: true };
  if (left < DAY) return { text: `Caduca en ${Math.floor(left / HOUR)} h`, soon: true };
  const days = Math.floor(left / DAY);
  return { text: days === 1 ? "Caduca mañana" : `Caduca en ${days} días`, soon: false };
}
