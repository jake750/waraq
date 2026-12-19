// Tab stops: where the words after a tab begin (or end, or are centred). A paragraph keeps its own as
// a short text ("96 c240 e480"): pixels at 100 % from the edge its lines start at.

/** s: the words start there; c: are centred on it; e: end at it; d: their decimal point sits on it. */
export type StopKind = "s" | "c" | "e" | "d";
export type Stop = { at: number; kind: StopKind };
export const STOP_KINDS: StopKind[] = ["s", "c", "e", "d"];
/** With no stops of its own a line has one every half inch, as in Word. */
export const TAB = 48;

export function readStops(s: unknown): Stop[] {
  const out: Stop[] = [];
  for (const p of String(s ?? "").split(" ").slice(0, 40)) {
    const m = /^([sced]?)(\d{1,4}(?:\.\d+)?)$/.exec(p);
    if (m && Number(m[2]) > 0) out.push({ kind: (m[1] || "s") as StopKind, at: Number(m[2]) });
  }
  return out.sort((a, b) => a.at - b.at).filter((x, i, l) => !i || x.at - l[i - 1].at >= 2);
}
export const writeStops = (list: Stop[]): string | null =>
  readStops(list.map((x) => `${x.kind}${Math.round(x.at * 10) / 10}`).join(" "))
    .map((x) => `${x.kind === "s" ? "" : x.kind}${x.at}`)
    .join(" ") || null;

/** The stop a tab that begins at `x` goes to, or null when there is none before the end of the line. */
export function nextStop(x: number, stops: Stop[], room: number): Stop | null {
  const own = stops.find((s) => s.at > x + 1);
  if (own) return own.at <= room + 1 ? own : null;
  const at = (Math.floor((x + 1) / TAB) + 1) * TAB;
  return at <= room ? { at, kind: "s" } : null;
}
/** How wide the tab is. `words`: how far the words after it reach (for "d": up to their decimal point). */
export function tabWidth(x: number, stop: Stop | null, words: number): number {
  if (!stop) return 0;
  // A hair less where words end at the edge, so rounding never sends them to the next line.
  const w = stop.kind === "s" ? stop.at - x : stop.at - x - (stop.kind === "c" ? words / 2 : words) - 0.3;
  return Math.max(0, Math.round(w * 10) / 10);
}
/** Where the decimal point of a number at the start of these words is (its length, when it has none). */
export function pointAt(words: string): number {
  const n = /^[\s\p{Sc}+\-−(]*[\d٠-٩][\d٠-٩.,٬٫]*/u.exec(words)?.[0];
  if (n === undefined) return words.length;
  const arabic = n.indexOf("٫");
  if (arabic >= 0) return arabic;
  const m = /[.,](?!.*[.,])(?=[\d٠-٩]*$)/.exec(n);
  // "1,234" is a whole number: a comma with three digits after it only groups them.
  return m && !(m[0] === "," && /^,\d{3}$/.test(n.slice(m.index))) ? m.index : n.length;
}
