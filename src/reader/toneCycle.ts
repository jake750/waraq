import type { PageTone } from "../prefs";

/** The page colours a tap on the tone button steps through, in order. */
export const TONE_CYCLE: Exclude<PageTone, "auto">[] = ["day", "night", "sepia"];

/**
 * The tone after `shown` (what the page looks like now; "match the app" shows as day or night).
 * Wraps from the last back to the first.
 */
export function nextTone(shown: Exclude<PageTone, "auto">): Exclude<PageTone, "auto"> {
  return TONE_CYCLE[(TONE_CYCLE.indexOf(shown) + 1) % TONE_CYCLE.length];
}
