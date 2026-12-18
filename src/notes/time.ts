// Times of reminders and due dates. Kept apart from notes.ts so App can look for what is due without
// loading the text editor.

export type Repeat = "day" | "week" | "month";

/** The same time `repeat` later: a monthly one stays on its day, or the month's last when it has none. */
export function nextTime(at: number, repeat: Repeat, now: number): number {
  const first = new Date(at);
  let i = 0;
  let d = new Date(at);
  while (d.getTime() <= now) {
    i++;
    d = new Date(at);
    if (repeat === "day") d.setDate(first.getDate() + i);
    else if (repeat === "week") d.setDate(first.getDate() + 7 * i);
    else {
      d.setDate(1);
      d.setMonth(first.getMonth() + i);
      d.setDate(Math.min(first.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
  }
  return d.getTime();
}

/** Ready-made times: in an hour, tonight at 8, tomorrow at 9, a week from now at 9. */
export function quickTimes(now: number): { key: "hour" | "tonight" | "tomorrow" | "week"; at: number }[] {
  const at = (days: number, h: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(h, 0, 0, 0);
    return d.getTime();
  };
  const tonight = at(0, 20);
  return [{ key: "hour" as const, at: now + 3_600_000 }, ...(tonight - now > 600_000 ? [{ key: "tonight" as const, at: tonight }] : []), { key: "tomorrow" as const, at: at(1, 9) }, { key: "week" as const, at: at(7, 9) }];
}

/** A time for `<input type="datetime-local">`, in local time. */
export function localInput(at: number): string {
  const d = new Date(at);
  return new Date(at - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Local day as YYYY-MM-DD, what a due date is kept as. */
export const dayOf = (at: number) => localInput(at).slice(0, 10);
