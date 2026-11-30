/**
 * Trade windows: a collection may only allow accepting trades at certain
 * times of the week (say, weekends). Publishing, offering, countering and
 * rejecting stay open all the time. Pure module: the server enforces it and
 * the client shows it with the same code.
 */

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
type Day = (typeof DAYS)[number];

/** "sat 00:00": a day of the week and a time, in the window's time zone. */
export type WeekTime = `${Day} ${string}`;

/** `from` and `to` are both inclusive minutes ("sun 23:59" lasts to the end). */
export type WeeklySlot = { from: WeekTime; to: WeekTime };

export type TradeWindow = {
  /** IANA zone the times are in, e.g. "Europe/Madrid" (DST included). */
  timeZone: string;
  open: readonly WeeklySlot[];
};

export type TradeWindowState =
  | { enabled: false }
  | {
      enabled: true;
      open: boolean;
      /** When it next closes (if open) or opens (if closed). */
      next: WeekTime;
      /** While open: the slot's start and minutes since then. */
      opened?: { from: WeekTime; minutesAgo: number };
    };

const WEEK = 7 * 24 * 60;

/** Minutes since Sunday 00:00 for a "sat 18:30" string. */
function parse(t: WeekTime): number {
  const [day, time] = t.split(" ");
  const [h, m] = time.split(":").map(Number);
  const d = DAYS.indexOf(day as Day);
  if (d < 0 || !(h >= 0 && h < 24) || !(m >= 0 && m < 60)) {
    throw new Error(`Bad trade window time: ${t}`);
  }
  return d * 24 * 60 + h * 60 + m;
}

function format(minute: number): WeekTime {
  const m = ((minute % WEEK) + WEEK) % WEEK;
  const day = DAYS[Math.floor(m / (24 * 60))];
  const hh = String(Math.floor((m % (24 * 60)) / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${day} ${hh}:${mm}`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Minutes since Sunday 00:00 of `now` in `timeZone`. */
function weekMinute(now: Date, timeZone: string): number {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  const parts = Object.fromEntries(f.formatToParts(now).map((p) => [p.type, p.value]));
  const d = DAYS.indexOf(parts.weekday.toLowerCase().slice(0, 3) as Day);
  return d * 24 * 60 + Number(parts.hour) * 60 + Number(parts.minute);
}

/** Is the window open at `now`, and when does that change? */
export function tradeWindowState(
  window: TradeWindow | undefined,
  now: Date = new Date(),
): TradeWindowState {
  if (!window || window.open.length === 0) return { enabled: false };
  const m = weekMinute(now, window.timeZone);
  const slots = window.open.map((s) => {
    const from = parse(s.from);
    // Inclusive end: "sun 23:59" runs until the minute after.
    const length = (((parse(s.to) + 1 - from) % WEEK) + WEEK) % WEEK || WEEK;
    return { from, length };
  });
  const since = (from: number) => (((m - from) % WEEK) + WEEK) % WEEK;
  const current = slots.find((s) => since(s.from) < s.length);
  if (current) {
    return {
      enabled: true,
      open: true,
      next: format(current.from + current.length - 1),
      opened: { from: format(current.from), minutesAgo: since(current.from) },
    };
  }
  const upcoming = slots.reduce((a, b) =>
    (((a.from - m) % WEEK) + WEEK) % WEEK <= (((b.from - m) % WEEK) + WEEK) % WEEK ? a : b,
  );
  return { enabled: true, open: false, next: format(upcoming.from) };
}

const DAY_NAMES: Record<Day, string> = {
  sun: "domingo",
  mon: "lunes",
  tue: "martes",
  wed: "miércoles",
  thu: "jueves",
  fri: "viernes",
  sat: "sábado",
};

/** "el sábado a las 00:00" (UI copy). */
export function weekTimeLabel(t: WeekTime): string {
  const [day, time] = t.split(" ");
  return `el ${DAY_NAMES[day as Day]} a las ${time}`;
}

/** UI copy for a closed window, also used as the server's error message. */
export function closedWindowMessage(state: TradeWindowState): string {
  if (!state.enabled || state.open) return "";
  return `Los tratos solo se aceptan en la ventana de tratos. Abre ${weekTimeLabel(state.next)}.`;
}
