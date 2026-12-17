import type { Match, PageLayout } from "../text/search";
import type { HighlightRect } from "./PageView";

/** Rectangles (PDF user space) covering a match: one per line, the union of its letters' boxes. */
export function matchRects(layout: PageLayout, m: Match, current: boolean): HighlightRect[] {
  const lines = new Map<number, { x1: number; x2: number; y: number; h: number }>();
  for (let i = m.start; i < m.end; i++) {
    const b = layout.boxes[i];
    if (!b || b.w === 0 || layout.text[i] === "\n") continue;
    const key = Math.round(b.y);
    const l = lines.get(key);
    if (!l) lines.set(key, { x1: b.x, x2: b.x + b.w, y: b.y, h: b.h });
    else {
      l.x1 = Math.min(l.x1, b.x);
      l.x2 = Math.max(l.x2, b.x + b.w);
      l.h = Math.max(l.h, b.h);
    }
  }
  return [...lines.values()].map((l) => ({ x: l.x1, y: l.y, w: l.x2 - l.x1, h: l.h, current }));
}

/** Every page's hits and their outlines (key: 1-based page), as `pageHits` last built them. */
export type PageHits = Map<number, { matches: Match[]; rects: HighlightRect[] }>;

/**
 * The outlines of every hit, page by page. A page whose hits are the very ones `prev` had keeps
 * its rectangles (the same array): while a search scans a long file, each batch then only
 * outlines the new pages, and the pages on screen don't redraw their highlights every batch.
 */
export function pageHits(results: Match[], layoutOf: (page: number) => PageLayout | undefined, prev?: PageHits): PageHits {
  const groups = new Map<number, Match[]>();
  for (const m of results) {
    const g = groups.get(m.page);
    if (g) g.push(m);
    else groups.set(m.page, [m]);
  }
  const out: PageHits = new Map();
  for (const [page, matches] of groups) {
    const old = prev?.get(page + 1);
    if (old && old.matches.length === matches.length && old.matches.every((m, i) => m === matches[i])) {
      out.set(page + 1, old);
      continue;
    }
    const layout = layoutOf(page);
    if (layout) out.set(page + 1, { matches, rects: matches.flatMap((m) => matchRects(layout, m, false)) });
  }
  return out;
}
