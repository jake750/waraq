// The page's own text as paragraphs, so "Edit text" can turn one into a text box: its words, where
// each line sits (to paint over the original), its size, line spacing and alignment.

import type { PageLayout } from "../text/search";
import type { Pt, Rect, Rgb } from "./marks";

export type Paragraph = {
  text: string;
  /** One box per line, in PDF user space, padded a little to cover ascenders and marks. */
  lines: Rect[];
  box: Rect;
  size: number;
  /** Distance between baselines as a multiple of the size. */
  lh: number;
  /** Top-left corner for a text box whose first baseline sits where the paragraph's does. */
  at: Pt;
  align: "start" | "center" | "end";
};

type Line = { text: string; x0: number; x1: number; base: number; size: number };

/** Marks a glyph the PDF gave no Unicode value: the user sees a word is missing and can type it. */
export const MISSING = "\uFFFD";

function linesOf(l: PageLayout): Line[] {
  const out: Line[] = [];
  let start = 0;
  for (let i = 0; i <= l.text.length; i++) {
    if (i < l.text.length && l.text[i] !== "\n") continue;
    // Missing glyphs put back as a visible mark (in reverse, so earlier offsets stay right).
    let raw = l.text.slice(start, i);
    for (const at of [...(l.missing ?? [])].reverse()) if (at >= start && at <= i) raw = raw.slice(0, at - start) + MISSING + raw.slice(at - start);
    const text = raw.trim();
    const boxes = l.boxes.slice(start, i).filter((b) => b.w > 0);
    if (text && boxes.length) {
      const size = Math.max(...boxes.map((b) => b.h)) / 1.1;
      // Boxes sit 0.22 × size under the baseline (see `buildPageLayout`); the lowest is the line's.
      const base = Math.min(...boxes.map((b) => b.y + (b.h / 1.1) * 0.22));
      out.push({ text, x0: Math.min(...boxes.map((b) => b.x)), x1: Math.max(...boxes.map((b) => b.x + b.w)), base, size });
    }
    start = i + 1;
  }
  return out;
}

const DEFAULT_LH = 1.45;

/** Lines of one size, close together and overlapping sideways, make a paragraph. */
export function paragraphsOf(layout: PageLayout): Paragraph[] {
  const groups: Line[][] = [];
  for (const l of linesOf(layout)) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    const gap = last ? last.base - l.base : Infinity;
    const sameSize = last && Math.abs(last.size - l.size) <= Math.max(last.size, l.size) * 0.1;
    const overlap = last && Math.min(last.x1, l.x1) - Math.max(last.x0, l.x0) > 0;
    // The step from the first to the second line sets the paragraph's spacing; a bigger step later starts a new one.
    const step = g && g.length > 1 ? g[0].base - g[1].base : null;
    if (last && sameSize && overlap && gap > 0 && gap <= l.size * 1.8 && (step === null || gap <= step * 1.25)) g.push(l);
    else groups.push([l]);
  }
  return groups.map((g) => {
    const size = Math.max(...g.map((l) => l.size));
    const x0 = Math.min(...g.map((l) => l.x0));
    const x1 = Math.max(...g.map((l) => l.x1));
    const lh = g.length > 1 ? (g[0].base - g[g.length - 1].base) / (g.length - 1) / size : DEFAULT_LH;
    const pad = size * 0.25;
    const lines = g.map((l) => ({ x: l.x0 - 1, y: l.base - pad, w: l.x1 - l.x0 + 2, h: size + pad * 1.6 }));
    const lo = Math.min(...lines.map((r) => r.y));
    const hi = Math.max(...lines.map((r) => r.y + r.h));
    const text = g.map((l) => l.text).join(" ");
    // Centred: every line's middle at the same place while the edges differ (titles, verses).
    const mids = g.map((l) => (l.x0 + l.x1) / 2);
    const centred = g.length > 1 && g.some((l) => x1 - l.x1 > size && l.x0 - x0 > size) && Math.max(...mids) - Math.min(...mids) < size * 0.5;
    return {
      text,
      lines,
      box: { x: x0 - 1, y: lo, w: x1 - x0 + 2, h: hi - lo },
      size: Math.round(size * 10) / 10,
      lh: Math.round(lh * 100) / 100,
      // The text box puts its first baseline one size under its top (see `drawTextBox`).
      at: [x0, g[0].base + size],
      // "start" is the paragraph's own side: the right for Arabic, the left for English.
      align: centred ? "center" : "start",
    };
  });
}

/** The paragraph under `at`, if any. */
export function paragraphAt(ps: Paragraph[], at: Pt): Paragraph | null {
  return ps.find((p) => p.lines.some((r) => at[0] >= r.x && at[0] <= r.x + r.w && at[1] >= r.y && at[1] <= r.y + r.h)) ?? null;
}

/**
 * The paper and ink colours of an area of the rendered page (RGBA pixels): the paper is the most
 * common colour, the ink the average of the pixels far from it.
 */
export function inkAndPaper(px: Uint8ClampedArray): { paper: Rgb; ink: Rgb } {
  const counts = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) {
    const k = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let best = 0;
  let most = -1;
  for (const [k, n] of counts) if (n > most) [best, most] = [k, n];
  const paper: [number, number, number] = [((best >> 10) & 31) * 8 + 4, ((best >> 5) & 31) * 8 + 4, (best & 31) * 8 + 4];
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    const d = Math.abs(px[i] - paper[0]) + Math.abs(px[i + 1] - paper[1]) + Math.abs(px[i + 2] - paper[2]);
    if (d < 240) continue; // antialiased edges are a mix of ink and paper
    sum[0] += px[i];
    sum[1] += px[i + 1];
    sum[2] += px[i + 2];
    n++;
  }
  const to = (v: number) => Math.round((v / 255) * 100) / 100;
  return {
    paper: paper.map((v) => to(Math.min(255, v))) as Rgb,
    ink: n ? (sum.map((v) => to(v / n)) as Rgb) : [0, 0, 0],
  };
}
