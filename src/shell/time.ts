export type Ago = { unit: "now" | "min" | "h" | "d" | "date"; n: number };

/** From this many days on, a date reads better than "45 days ago". */
export const DATE_FROM_DAYS = 7;

const dayNumber = (t: number) => {
  const d = new Date(t);
  return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86_400_000);
};

/**
 * How long ago `then` was: minutes, then hours (same day, or under 12 hours), then calendar days
 * (so last night is "yesterday", not "19 hours ago"); from a week on, `date` (show the date itself).
 */
export function ago(then: number, now: number): Ago {
  const min = Math.floor((now - then) / 60_000);
  if (min < 1) return { unit: "now", n: 0 };
  if (min < 60) return { unit: "min", n: min };
  const days = dayNumber(now) - dayNumber(then);
  if (days < 1 || min < 12 * 60) return { unit: "h", n: Math.floor(min / 60) };
  return { unit: days >= DATE_FROM_DAYS ? "date" : "d", n: days };
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** A date format, made once: making one costs far more than using it, and a list needs one per row. */
export function dateFormat(locale: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}${JSON.stringify(o)}`;
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat(locale, o)));
  return f;
}

/** A past day as "3 Nov", with the year only when it isn't this year's. */
export function shortDate(then: number, now: number, locale: string): string {
  const sameYear = new Date(then).getFullYear() === new Date(now).getFullYear();
  return dateFormat(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(then);
}

/** When something happened, briefly: the time today, else the date and time ("3 Nov, 14:05"). */
export function lastCheckText(then: number, locale: string, now = Date.now()): string {
  const sameDay = new Date(then).toDateString() === new Date(now).toDateString();
  const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  return dateFormat(locale, sameDay ? time : { day: "numeric", month: "short", ...time }).format(then);
}
