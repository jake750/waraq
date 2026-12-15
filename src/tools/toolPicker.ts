/**
 * Folds text for a forgiving search: case, Arabic marks, and the letters people type either way
 * (أ إ آ become ا through NFKD and the marks; ة ه and ى ي by hand).
 */
export function foldText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}|\u0640/gu, "")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();
}

/** True when every word of `query` is found in one of `texts` (a tool's name or its description). */
export function matchTool(query: string, ...texts: string[]): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const hay = texts.map(foldText).join(" ");
  return words.every((w) => hay.includes(w));
}

/** How many recently used tools the Tools screen shows. */
export const RECENT_TOOLS = 3;

/** `id` moved to the front of the recently used tools, without repeats, at most `max` long. */
export function pushRecentTool<T>(list: readonly T[], id: T, max = RECENT_TOOLS): T[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}
