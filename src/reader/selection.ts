// Text selected in the reader, turned into what the editor's text marks hold: one rect per line in
// the page's PDF user space (points, y up), so a highlight made from the reader is the same as one
// drawn in the editor.

import type { Rect } from "../editor/marks";

/** How much two rects must share vertically, as a share of the shorter one, to sit on one line. */
const SAME_LINE = 0.5;

/**
 * The browser gives a selection as many small rects (a span each, often overlapping). Rects that
 * share most of their height are one line: each line becomes the one rect around its pieces.
 * Lines come out top to bottom. Empty rects are dropped.
 */
export function lineRects(rects: Rect[]): Rect[] {
  const lines: Rect[] = [];
  for (const r of rects) {
    if (r.w <= 0.5 || r.h <= 0.5) continue;
    const line = lines.find((l) => {
      const shared = Math.min(l.y + l.h, r.y + r.h) - Math.max(l.y, r.y);
      return shared >= SAME_LINE * Math.min(l.h, r.h);
    });
    if (!line) {
      lines.push({ ...r });
      continue;
    }
    const x1 = Math.min(line.x, r.x);
    const y1 = Math.min(line.y, r.y);
    const x2 = Math.max(line.x + line.w, r.x + r.w);
    const y2 = Math.max(line.y + line.h, r.y + r.h);
    Object.assign(line, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }
  return lines.sort((a, b) => b.y - a.y);
}

/** A rect on screen (CSS pixels, relative to the page) → user space, through the page's viewport. */
export function toUserRect(r: { left: number; top: number; width: number; height: number }, toPdf: (x: number, y: number) => number[]): Rect {
  const [ax, ay] = toPdf(r.left, r.top);
  const [bx, by] = toPdf(r.left + r.width, r.top + r.height);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

/** The text item a span of the text layer shows (the fields of `GlyphItem` this needs). */
type Item = { str: string; dir: string; width: number; transform: number[] };

/**
 * The part of a text item a selection covers, `from` to `to` (UTF-16 offsets in `str`, as the
 * selection gives them): its text cut down and its box narrowed to those letters, so copying two
 * words out of a long Arabic line copies those two words and not the whole line. `str` is in
 * reading order; an RTL item is drawn right to left, so its first letters sit at the right end.
 */
export function clipItem<T extends Item>(item: T, from: number, to: number): T {
  const all = [...item.str];
  const n = all.length;
  const a = [...item.str.slice(0, Math.max(0, from))].length;
  const b = [...item.str.slice(0, Math.max(from, to))].length;
  if (n === 0 || (a === 0 && b >= n)) return item;
  const step = item.width / n;
  // Letters a..b in reading order; on the page an RTL item puts them at n-b..n-a from the left.
  const left = item.dir === "rtl" ? n - b : a;
  const [sa, sb, sc, sd, x, y] = item.transform;
  // Along the item's own baseline (a turned item moves along its direction).
  const len = Math.hypot(sa, sb) || 1;
  const dx = (step * left * sa) / len;
  const dy = (step * left * sb) / len;
  return { ...item, str: all.slice(a, b).join(""), width: step * (b - a), transform: [sa, sb, sc, sd, x + dx, y + dy] };
}
