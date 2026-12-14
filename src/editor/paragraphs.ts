// The page's own text as paragraphs, so "Edit text" can turn one into a text box: its words, where
// each line sits (to paint over the original), its size, line spacing and alignment.

import type { PageLayout } from "../text/search";
import type { Face, Pt, Rect, Rgb } from "./marks";

export type Paragraph = {
  text: string;
  /** Each line's own words, top to bottom. */
  parts: string[];
  /** One box per line, in PDF user space, padded a little to cover ascenders and marks. */
  lines: Rect[];
  box: Rect;
  size: number;
  /** Distance between baselines as a multiple of the size. */
  lh: number;
  /** Top-left corner for a text box whose first baseline sits where the paragraph's does. */
  at: Pt;
  align: "start" | "center" | "end" | "justify";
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
    // Arabic documents often set lines nearly two sizes apart: up to 2.3 still reads as one paragraph.
    if (last && sameSize && overlap && gap > 0 && gap <= l.size * 2.3 && (step === null || gap <= step * 1.25)) g.push(l);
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
    // Justified: every line but the last reaches both edges.
    const full = (l: Line) => l.x0 - x0 < size * 0.4 && x1 - l.x1 < size * 0.4;
    const justified = g.length > 1 && g.slice(0, -1).every(full);
    const centred = g.length > 1 && g.some((l) => x1 - l.x1 > size && l.x0 - x0 > size) && Math.max(...mids) - Math.min(...mids) < size * 0.5;
    return {
      text,
      parts: g.map((l) => l.text),
      lines,
      box: { x: x0, y: lo, w: x1 - x0, h: hi - lo },
      size: Math.round(size * 10) / 10,
      lh: Math.round(lh * 100) / 100,
      // The text box puts its first baseline one size under its top (see `drawTextBox`).
      at: [x0, g[0].base + size],
      // "start" is the paragraph's own side: the right for Arabic, the left for English.
      align: centred ? "center" : justified ? "justify" : "start",
    };
  });
}

/**
 * The room a paragraph's box gets: the text column it sits in, not only the width of its words.
 * A one-line paragraph is exactly as wide as its words, and the app's face is often a little
 * wider than the page's, so without the room the line would wrap onto the paragraph below.
 * The box keeps its start edge (right for Arabic); centred and justified boxes keep their width.
 */
export function roomFor(ps: Paragraph[], p: Paragraph, rtl: boolean): { x: number; w: number } {
  const { x, w } = p.box;
  if (p.align !== "start") return { x, w };
  const col = ps.filter((q) => q.box.x < x + w && q.box.x + q.box.w > x);
  const left = Math.min(x, ...col.map((q) => q.box.x));
  const right = Math.max(x + w, ...col.map((q) => q.box.x + q.box.w));
  return rtl ? { x: left, w: x + w - left } : { x, w: right - x };
}

/**
 * The size an "Edit text" box is set in, so its words take no more room than the page's own: the
 * app's faces are often wider than the page's font, and a wider line would wrap onto the line
 * below. `lines` holds each line's width on the page and in the app's face at `size`. The size
 * shrinks by at most a quarter; the spacing between baselines stays what it was.
 */
export function fitSize(size: number, lh: number, lines: { page: number; ours: number }[]): { size: number; lh: number } {
  const ratios = lines.filter((l) => l.ours > 0 && l.page > 0).map((l) => l.page / l.ours);
  const f = Math.max(0.75, Math.min(1, ...ratios));
  if (f >= 0.995) return { size, lh };
  const fitted = Math.floor(size * f * 10) / 10;
  return { size: fitted, lh: Math.round(((size * lh) / fitted) * 100) / 100 };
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
  // The paper is the exact mean of the commonest colour's pixels, not the middle of its bucket:
  // a cover off by even 3/255 shows on white paper.
  const pap = [0, 0, 0];
  let pn = 0;
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if ((((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3)) === best) {
      pap[0] += px[i];
      pap[1] += px[i + 1];
      pap[2] += px[i + 2];
      pn++;
    }
  }
  const paper = pap.map((v) => v / pn);
  for (let i = 0; i < px.length; i += 4) {
    const d = Math.abs(px[i] - paper[0]) + Math.abs(px[i + 1] - paper[1]) + Math.abs(px[i + 2] - paper[2]);
    if (d < 240) continue; // antialiased edges are a mix of ink and paper
    sum[0] += px[i];
    sum[1] += px[i + 1];
    sum[2] += px[i + 2];
    n++;
  }
  const to = (v: number) => Math.round(v) / 255;
  return {
    paper: paper.map(to) as Rgb,
    ink: n ? (sum.map((v) => to(v / n)) as Rgb) : [0, 0, 0],
  };
}

/**
 * The face and weight closest to a PDF font, from its name (e.g. "ABCDEF+NotoNaskhArabic-Bold"):
 * naskh for the book faces Arabic documents use (and serif Latin), the app's sans otherwise.
 */
export function faceOf(fontName: string): { face: Face; bold: boolean } {
  const n = fontName.replace(/^[A-Z]{6}\+/, "");
  const naskh = /naskh|traditional|amiri|lotus|badr|scheherazade|times|serif(?!.*sans)|georgia|garamond|cambria|book|mudir|yakout|mohanad|typesetting|simplified|decotype|kufi(?!.*sans)|majalla|aldhabi|uthman|quran/i.test(n);
  const bold = /bold|black|heavy|semibold|demi|,b(?:old)?$|-b$/i.test(n);
  return { face: naskh ? "naskh" : "sans", bold };
}
