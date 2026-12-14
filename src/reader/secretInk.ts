// The secret page tone ("secret ink"): tapping the page-colour button ten times in a row brings
// it out, like lemon-juice writing held to a flame. It is never saved: closing the app hides it.

/** Taps in a row that bring the secret ink out. */
export const SECRET_TAPS = 10;
/** Longest pause between two taps that still counts them as in a row. */
export const SECRET_TAP_GAP_MS = 700;
/** From this tap in a row on, taps stop switching the colour (no ten flashes of the page). */
export const SECRET_HOLD_FROM = 5;
/** From this tap in a row on, the button wobbles: keep going. */
export const SECRET_HINT_FROM = 7;

export type TapStreak = { n: number; at: number };
/** What a tap does: switch the colour as usual, nothing, wobble the button, or bring out the ink. */
export type TapAction = "cycle" | "wait" | "hint" | "unlock";

/** Counts one tap on the page-colour button at `now` (ms) into the streak. */
export function secretTap(s: TapStreak, now: number): { s: TapStreak; action: TapAction } {
  const n = s.n > 0 && now - s.at <= SECRET_TAP_GAP_MS ? s.n + 1 : 1;
  if (n >= SECRET_TAPS) return { s: { n: 0, at: now }, action: "unlock" };
  return { s: { n, at: now }, action: n >= SECRET_HINT_FROM ? "hint" : n >= SECRET_HOLD_FROM ? "wait" : "cycle" };
}

/** For this run of the app only: whether the ink was found (it shows in the menu) and is on. */
export const secretSession = { found: false, on: false };
