// Where the reader jumped from (contents, search, links), so Alt+← and Alt+→ walk back and
// forward through those jumps the way a browser walks its history.

export type Jumps = { back: number[]; fwd: number[] };
export const NO_JUMPS: Jumps = { back: [], fwd: [] };
const MAX = 50;

/** A jump away from page `from`: it can be walked back to; anything ahead is dropped. */
export function recordJump(j: Jumps, from: number): Jumps {
  if (j.back[j.back.length - 1] === from) return { back: j.back, fwd: [] };
  return { back: [...j.back, from].slice(-MAX), fwd: [] };
}

/**
 * One step back (`dir` -1) or forward (+1) from `current`; null when there is nowhere to go. Places
 * are pages with how far down them the view was (12.4). A place the view is already on is skipped:
 * a step always moves.
 */
export function walkJumps(j: Jumps, current: number, dir: -1 | 1): { jumps: Jumps; to: number } | null {
  let from = dir < 0 ? j.back : j.fwd;
  while (from.length && Math.abs(from[from.length - 1] - current) < 0.01) from = from.slice(0, -1);
  const to = from[from.length - 1];
  if (to === undefined) return null;
  const rest = from.slice(0, -1);
  const other = [...(dir < 0 ? j.fwd : j.back), current].slice(-MAX);
  return { to, jumps: dir < 0 ? { back: rest, fwd: other } : { back: other, fwd: rest } };
}

/** How far through the document the view is, 0…1, from the scroll position. */
export function scrollProgress(top: number, contentHeight: number, viewHeight: number): number {
  const range = contentHeight - viewHeight;
  if (range <= 0) return 1;
  return Math.min(1, Math.max(0, top / range));
}
