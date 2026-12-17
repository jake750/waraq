// Pure layout maths for the viewer: where each page sits and which ones are worth rendering.

export function pageOffsets(heights: number[], gap: number): number[] {
  const out: number[] = [];
  let y = 0;
  for (const h of heights) {
    out.push(y);
    y += h + gap;
  }
  return out;
}

/**
 * Indices (0-based) of pages intersecting the viewport, plus `overscan` on each side.
 * `tops`: `pageOffsets(heights, gap)` when the caller already has it (it runs on every scroll).
 */
export function visiblePages(scrollTop: number, viewport: number, heights: number[], gap: number, overscan: number, tops = pageOffsets(heights, gap)): number[] {
  if (heights.length === 0) return [];
  const bottom = scrollTop + viewport;
  // Binary search for the first page whose bottom is below scrollTop.
  let lo = 0;
  let hi = heights.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tops[mid] + heights[mid] <= scrollTop) lo = mid + 1;
    else hi = mid;
  }
  let last = lo;
  while (last + 1 < heights.length && tops[last + 1] < bottom) last++;
  const from = Math.max(0, lo - overscan);
  const to = Math.min(heights.length - 1, last + overscan);
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

/** Two-page spreads (1-based page numbers). With `coverAlone`, page 1 stands by itself like a book cover. */
export function spreadGroups(pageCount: number, coverAlone: boolean): number[][] {
  const out: number[][] = [];
  let p = 1;
  if (coverAlone && pageCount > 0) out.push([p++]);
  while (p <= pageCount) {
    out.push(p + 1 <= pageCount ? [p, p + 1] : [p]);
    p += 2;
  }
  return out;
}

export function fitScale(mode: "width" | "page", page: { w: number; h: number }, box: { w: number; h: number }): number {
  const sw = box.w / page.w;
  return mode === "width" ? sw : Math.min(sw, box.h / page.h);
}

/**
 * Scale of each row (1-based page numbers per row). When fitting, every row fits on its own, so a
 * landscape page among portrait ones fills the width too; `box` is the room left after padding.
 */
export function rowScales(
  rows: number[][],
  sizes: { w: number; h: number }[],
  fit: "width" | "page" | null,
  manual: number,
  box: { w: number; h: number },
  gap: number,
  perRow = 1,
): number[] {
  return rows.map((r) => {
    if (!fit) return manual;
    // A lone page in spread view (the cover) keeps half the width, like its neighbours.
    const w = r.reduce((s, pg) => s + sizes[pg - 1].w, 0) * (perRow / r.length);
    const h = Math.max(...r.map((pg) => sizes[pg - 1].h));
    const avail = { w: Math.max(100, box.w - (perRow - 1) * gap), h: Math.max(100, box.h) };
    return fitScale(fit, { w, h }, avail);
  });
}

/**
 * Canvas bitmap size for a page shown at `cssW`×`cssH`: the device ratio, lowered when the
 * bitmap would exceed `maxPixels` (big zoom on a phone otherwise blanks the page or crashes).
 */
export function canvasPixels(cssW: number, cssH: number, ratio: number, maxPixels: number) {
  const fit = Math.sqrt(maxPixels / (cssW * cssH));
  const r = Math.min(ratio, fit);
  return { w: Math.floor(cssW * r), h: Math.floor(cssH * r), ratio: r };
}

/** Sizes with page `index` corrected; the same array when nothing changed. */
export function withPageSize<S extends { w: number; h: number }>(sizes: S[], index: number, size: S): S[] {
  const old = sizes[index];
  if (!old || (Math.abs(old.w - size.w) < 0.5 && Math.abs(old.h - size.h) < 0.5)) return sizes;
  const next = sizes.slice();
  next[index] = size;
  return next;
}

/** A typed page number; accepts Arabic-Indic (٠-٩) and Persian (۰-۹) digits. NaN when empty. */
export function parsePageNumber(s: string): number {
  const ascii = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
  return parseInt(ascii, 10);
}

/**
 * Where a vertical position in the page stack falls: the row, and how far down it (0–1, or past
 * either end inside a gap). After a zoom the same row and fraction land under the same finger.
 */
export function rowAt(y: number, tops: number[], heights: number[]): { row: number; frac: number } {
  const row = rowIndexAt(y, tops);
  const h = heights[row] || 1;
  return { row, frac: (y - (tops[row] ?? 0)) / h };
}

/**
 * The last row starting at or above `y` (0 when none does): a binary search, since it runs on
 * every scroll event and a long book has thousands of rows.
 */
export function rowIndexAt(y: number, tops: number[]): number {
  let lo = 0;
  let hi = tops.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tops[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

/**
 * Row index of every page (1-based page numbers in `rows`): looking a page's row up is then
 * instant, instead of searching every row on each render.
 */
export function rowIndex(rows: number[][]): Map<number, number> {
  const out = new Map<number, number>();
  rows.forEach((r, i) => r.forEach((pg) => out.set(pg, i)));
  return out;
}

/** Two taps this close in time (ms) and place (px) are one double tap. */
export const DOUBLE_TAP_MS = 300;
export const DOUBLE_TAP_PX = 40;

export type Tap = { x: number; y: number; t: number };

/** True when `next` completes a double tap started by `prev`. */
export function isDoubleTap(prev: Tap | null, next: Tap): boolean {
  return !!prev && next.t - prev.t <= DOUBLE_TAP_MS && Math.hypot(next.x - prev.x, next.y - prev.y) <= DOUBLE_TAP_PX;
}

/**
 * The scale a double tap goes to: back to the page width when zoomed in past it,
 * otherwise in, to 2.5× (at most `max`).
 */
export function doubleTapScale(scale: number, widthScale: number, max: number): number {
  if (scale > widthScale * 1.05) return widthScale;
  return Math.min(max, Math.max(scale, widthScale) * 2.5);
}

/**
 * Where a pinch that ends at `scale` settles: on the page width when it ends near it (within 8%),
 * so zooming in and out again brings the page back to its own size and middle, not to 97% of it;
 * likewise on the whole page (`pageScale`) near that. Anywhere else the pinch keeps its size, in
 * and out: a tablet can shrink the pages to see several at once.
 */
export function pinchSettles(scale: number, widthScale: number, pageScale = widthScale): "width" | "page" | number {
  if (Math.abs(scale / widthScale - 1) < 0.08) return "width";
  if (pageScale < widthScale && Math.abs(scale / pageScale - 1) < 0.08) return "page";
  return scale;
}

export type Region = { x: number; y: number; w: number; h: number };

/**
 * The part of a page (w × h, CSS px) to draw sharp when the whole page can't be: what the view
 * shows of it (`view`, in the page's coordinates), grown by `margin` of the view on every side so
 * a little scrolling needs no new drawing, and clamped to the page. Null when none of it shows.
 */
export function detailRegion(w: number, h: number, view: Region, margin: number): Region | null {
  const x0 = Math.max(0, view.x), y0 = Math.max(0, view.y);
  const x1 = Math.min(w, view.x + view.w), y1 = Math.min(h, view.y + view.h);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  const mx = view.w * margin, my = view.h * margin;
  const x = Math.max(0, Math.floor(x0 - mx)), y = Math.max(0, Math.floor(y0 - my));
  return { x, y, w: Math.min(w, Math.ceil(x1 + mx)) - x, h: Math.min(h, Math.ceil(y1 + my)) - y };
}

/** True when region `a` contains the shown part of `view` (both in the same page coordinates). */
export function regionCovers(a: Region, view: Region, w: number, h: number): boolean {
  const x0 = Math.max(0, view.x), y0 = Math.max(0, view.y);
  const x1 = Math.min(w, view.x + view.w), y1 = Math.min(h, view.y + view.h);
  return a.x <= x0 + 0.5 && a.y <= y0 + 0.5 && a.x + a.w >= x1 - 0.5 && a.y + a.h >= y1 - 0.5;
}

/**
 * Whether a scroller is at its end in direction `dir` (1 down, -1 up), within 2px. In single view
 * a key that pages down only turns the page once the page's own bottom is in view.
 */
export function atScrollEdge(top: number, contentHeight: number, viewHeight: number, dir: 1 | -1): boolean {
  return dir > 0 ? top + viewHeight >= contentHeight - 2 : top <= 2;
}

/**
 * How far down its page the view's top is, 0–1 (`pageTop`: where the page starts in the scroller),
 * rounded to a thousandth. Saved when a document closes, so it opens again on the same lines.
 */
export function placeInPage(scrollTop: number, pageTop: number, pageHeight: number): number {
  if (pageHeight <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, (scrollTop - pageTop) / pageHeight)) * 1000) / 1000;
}

/**
 * Whether a page wider than the view can still move toward `dir` (1: the right edge comes into
 * view, -1: the left one). `max` is scrollWidth − clientWidth; in an RTL box scrollLeft runs from 0
 * (right edge) down to −max, in an LTR box from 0 (left edge) up to max.
 */
export function canPan(scrollLeft: number, max: number, boxRtl: boolean, dir: 1 | -1): boolean {
  if (max <= 1) return false;
  const fromLeft = boxRtl ? scrollLeft + max : scrollLeft; // 0 at the left edge, max at the right
  return dir > 0 ? fromLeft < max - 1 : fromLeft > 1;
}
