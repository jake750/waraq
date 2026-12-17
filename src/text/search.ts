import type { PDFDocumentProxy } from "pdfjs-dist";
import { detectRtl, foldChar, isRemovable } from "./arabic";
import { cleanupIfIdle } from "../reader/pageLease";

// ---------------------------------------------------------------------------
// Page text in reading order
//
// PDFs draw glyphs left to right, so Arabic arrives in *visual* order, often one
// glyph per item, as presentation forms (ﺻ ﻔ ﻟ) with harakat as separate items.
// pdf.js only reverses items it thinks are RTL. We undo that, put every glyph back
// at its x position, rebuild lines by baseline, attach marks to their letter, then
// convert each line to logical order (RTL lines reversed, Latin/digit runs kept).
// ---------------------------------------------------------------------------

export type GlyphItem = {
  str: string;
  dir: string;
  width: number;
  height: number;
  hasEOL: boolean;
  transform: number[];
};

type Kind = "L" | "R" | "N";
type Cluster = { text: string; x: number; w: number; y: number; size: number; kind: Kind; space: boolean };
/** `ch` is a letter with any marks that arrived in the same item, or a lone mark run. */
type Glyph = { ch: string; x: number; w: number; y: number; size: number };

const MARK = /\p{Mn}/u;
const PRESENTATION = /[ﭐ-﷿ﹰ-﻿]/;
const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR_CHAR = /[\p{L}\p{Nd}]/u; // letters (non-RTL) and digits: digits keep LTR order inside Arabic

function kindOf(text: string): Kind {
  const c = text[0] ?? "";
  if (RTL_CHAR.test(c) && !/\p{Nd}/u.test(c)) return "R";
  if (LTR_CHAR.test(c)) return "L";
  return "N";
}

// Fonts like Arial share one glyph between Arabic letters and their Persian/Urdu twins, and PDF
// writers often name the glyph by the Persian form. Initial/medial forms look identical, so read
// them as Arabic; dotless final/isolated Farsi yeh reads as alef maksura (same shape).
const SHARED_FORMS: Record<string, string> = {
  "ﯼ": "ى",
  "ﯽ": "ى",
  "ﯾ": "ي",
  "ﯿ": "ي",
  "ﮪ": "ه",
  "ﮫ": "ه",
  "ﮬ": "ه",
  "ﮭ": "ه",
  "ﮐ": "ك",
  "ﮑ": "ك",
};

/** Presentation forms → normal letters (ﻻ → لا, ﺻ → ص). Isolated mark forms lose NFKC's leading space. */
function unpresent(c: string): string {
  if (SHARED_FORMS[c]) return SHARED_FORMS[c];
  return PRESENTATION.test(c) ? c.normalize("NFKC").replace(/^ (?=\p{Mn})/u, "") : c;
}

const LTR_UNIT = /^[\p{L}\p{Nd}]/u;
const NUMBER_SEP = /^[.,:/،٫٬]$/;

/**
 * An RTL item's units (logical order, as pdf.js gives them) back in drawing order. pdf.js reversed
 * the item but kept runs that read left to right (numbers, Latin words) in their order, so those
 * are turned once more: "رقم ١٢٣" was drawn with its digits as "١٢٣", not "٣٢١".
 */
export function drawingOrder(units: string[]): string[] {
  units.reverse();
  const ltr = (i: number) => RTL_CHAR.test(units[i]?.[0] ?? "") ? /^\p{Nd}/u.test(units[i]) : LTR_UNIT.test(units[i] ?? "");
  const digit = (i: number) => /^\p{Nd}/u.test(units[i] ?? "");
  for (let i = 0; i < units.length; ) {
    if (!ltr(i)) {
      i++;
      continue;
    }
    let j = i + 1;
    // A run goes on through a separator inside a number (1.5, 10:30) or a space between Latin words.
    while (j < units.length && (ltr(j) || (ltr(j + 1) && ((NUMBER_SEP.test(units[j]) && digit(j - 1) && digit(j + 1)) || (units[j] === " " && !digit(j - 1) && !digit(j + 1)))))) j++;
    units.splice(i, j - i, ...units.slice(i, j).reverse());
    i = j;
  }
  return units;
}

function explode(items: GlyphItem[]): Glyph[] {
  const out: Glyph[] = [];
  for (const it of items) {
    if (!it.str) continue;
    // Group each letter with the marks that follow it in the item (pdf.js strings are logical
    // within a letter), so a haraka delivered together with its letter stays on it.
    const units: string[] = [];
    for (const raw of it.str) {
      // Control codes are glyphs the PDF gave no Unicode value (often a ligature such as لله): like NUL.
      // eslint-disable-next-line no-control-regex -- matching control codes is the point
      const ch = /[\u0000-\u0008\u000e-\u001f]/.test(raw) ? "\u0000" : unpresent(raw);
      if (isMarkRun(ch) && units.length && !/\s$/.test(units[units.length - 1])) units[units.length - 1] += ch;
      else units.push(ch);
    }
    // pdf.js reversed RTL items into logical order; turn them back into drawing order.
    if (it.dir === "rtl") drawingOrder(units);
    const [a, b, c, d, x, y] = it.transform;
    const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height || 10;
    const step = units.length ? it.width / units.length : 0;
    units.forEach((ch, i) => {
      // Zero-width whitespace (writers glue it to harakat) is not a word break.
      if (step < 0.5 && /^\s+$/.test(ch)) return;
      out.push({ ch: step < 0.5 ? ch.replace(/\s+/g, "") : ch, x: x + step * i, w: step, y, size });
    });
  }
  return out;
}

function groupLines(glyphs: Glyph[]): Glyph[][] {
  const lines: { y: number; size: number; glyphs: Glyph[] }[] = [];
  for (const g of glyphs) {
    const line = lines.find((l) => Math.abs(l.y - g.y) <= Math.max(l.size, g.size) * 0.5);
    if (line) line.glyphs.push(g);
    else lines.push({ y: g.y, size: g.size, glyphs: [g] });
  }
  return lines.sort((p, q) => q.y - p.y).map((l) => l.glyphs);
}

/** A gap wider than this (in ems) between two glyphs is a space the PDF didn't write. */
const WORD_GAP = 0.15;

const isMarkRun = (s: string): boolean => s !== "" && [...s].every((c) => MARK.test(c));

function clustersOf(line: Glyph[]): Cluster[] {
  const bases = line.filter((g) => !isMarkRun(g.ch)).sort((p, q) => p.x - q.x);
  const marks = line.filter((g) => isMarkRun(g.ch));
  const clusters: Cluster[] = bases.map((g) => {
    // A glyph with no Unicode value (\u0000) still occupies its place, so it must not open a gap.
    // eslint-disable-next-line no-control-regex -- matching NUL is the point
    const text = g.ch.replace(/\u0000/g, "");
    return { text, x: g.x, w: g.w, y: g.y, size: g.size, kind: kindOf(text), space: text !== "" && text.trim() === "" };
  });
  // Writers place a mark at (or a hair before) the leading edge of its letter's box, so the
  // owner is the letter whose half-open box [x - 0.5, x + w) holds the mark; when two do, the
  // right-hand one. Otherwise the nearest letter centre.
  const owners = new Map<Cluster, string>();
  for (const m of marks) {
    let best: Cluster | undefined;
    for (const cl of clusters)
      if (!cl.space && m.x >= cl.x - 0.5 && m.x < cl.x + Math.max(cl.w, 0.5) && (!best || cl.x > best.x)) best = cl;
    if (!best) {
      let bestDist = Infinity;
      for (const cl of clusters) {
        const dist = Math.abs(m.x - (cl.x + cl.w / 2));
        if (!cl.space && dist < bestDist) {
          bestDist = dist;
          best = cl;
        }
      }
    }
    if (best) owners.set(best, (owners.get(best) ?? "") + m.ch);
  }
  // Marks go after the first letter, so a lam-alef ligature (ﻻ → لا) keeps its haraka on the lam.
  for (const [cl, m] of owners) {
    const chars = [...cl.text];
    let k = 1;
    while (k < chars.length && MARK.test(chars[k])) k++;
    cl.text = chars.slice(0, k).join("") + m + chars.slice(k).join("");
  }
  // Fill gaps the PDF left without a space character. Arabic fonts have narrow spaces (Noto Naskh's
  // is 0.25em), while letters of a word touch, so anything over 0.15em is a word break.
  const size = line[0]?.size ?? 10;
  const withGaps: Cluster[] = [];
  clusters.forEach((cl, i) => {
    const prev = clusters[i - 1];
    if (prev && !prev.space && !cl.space && cl.x - (prev.x + prev.w) > size * WORD_GAP)
      withGaps.push({
        text: " ",
        x: prev.x + prev.w,
        w: cl.x - (prev.x + prev.w),
        y: cl.y,
        size: cl.size,
        kind: "N",
        space: true,
      });
    withGaps.push(cl);
  });
  return withGaps;
}

/** Visual (left→right) clusters of one line → clusters in reading order.
 *  A small inverse of the Unicode bidi algorithm: give each cluster an embedding level
 *  (RTL line: Arabic 1, Latin/numbers 2; LTR line: Latin 0, Arabic 1, numbers inside Arabic 2),
 *  then undo the visual reordering by reversing runs of level ≥ 1, then ≥ 2. */
function logical(clusters: Cluster[]): Cluster[] {
  const rtl = detectRtl(clusters.map((c) => c.text).join(""));
  const n = clusters.length;
  type T = "L" | "R" | "D" | "N";
  const types: T[] = clusters.map((c) => (c.kind === "L" && /\p{Nd}/u.test(c.text[0] ?? "") ? "D" : c.kind));
  // A lone separator between two digits belongs to the number (1.5, 1,234, 10:30).
  for (let i = 1; i < n - 1; i++)
    if (types[i] === "N" && !clusters[i].space && types[i - 1] === "D" && types[i + 1] === "D" && /^[.,:/،٫٬]$/.test(clusters[i].text))
      types[i] = "D";
  // Digits right after Latin text read as Latin: "PDF 2", "Windows 11". A Latin run reads left to
  // right in either line direction, so "after" is the visual left side.
  const strongBefore = (i: number): T | undefined => {
    for (let j = i - 1; j >= 0; j--) if (types[j] === "L" || types[j] === "R") return types[j];
    return undefined;
  };
  const resolved: ("L" | "R" | "D")[] = types.map((t, i) => (t === "D" ? (strongBefore(i) === "L" ? "L" : "D") : (t as "L" | "R" | "D")));
  // Neutrals take their neighbours' direction when both agree (numbers count as Arabic here),
  // otherwise the line's.
  const side = (i: number, step: number): "L" | "R" | undefined => {
    for (let j = i + step; j >= 0 && j < n; j += step) if (types[j] !== "N") return resolved[j] === "L" ? "L" : "R";
    return undefined;
  };
  const base = rtl ? 1 : 0;
  const levels = clusters.map((_, i) => {
    const t = types[i] === "N" ? undefined : resolved[i];
    if (t === "R") return 1;
    if (t === "L") return rtl ? 2 : 0;
    if (t === "D") return 2; // a number inside Arabic
    const a = side(i, -1);
    const b = side(i, 1);
    if (a && a === b) return a === "R" ? 1 : rtl ? 2 : 0;
    return base;
  });
  let seq = clusters.map((c, i) => ({ c, lv: levels[i] }));
  for (const k of [1, 2]) {
    const out: typeof seq = [];
    let i = 0;
    while (i < seq.length) {
      if (seq[i].lv < k) {
        out.push(seq[i++]);
        continue;
      }
      let j = i;
      while (j < seq.length && seq[j].lv >= k) j++;
      out.push(...seq.slice(i, j).reverse());
      i = j;
    }
    seq = out;
  }
  // L4: a bracket in right-to-left text is drawn as its mirror image; read it as the one it stands for.
  return seq.map((e) => (e.lv % 2 && BIDI_MIRROR[e.c.text] ? { ...e.c, text: BIDI_MIRROR[e.c.text] } : e.c));
}

const BIDI_MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«", "‹": "›", "›": "‹" };

/** Where a character sits on the page, in PDF user space (y up). */
export type Box = { x: number; y: number; w: number; h: number };
/** `missing`: offsets in `text` where a glyph without a Unicode value was drawn (it is left out of `text`). */
export type PageLayout = { text: string; boxes: Box[]; missing?: number[] };

/** Page text in reading order plus one box per UTF-16 unit of that text. */
export function buildPageLayout(items: GlyphItem[]): PageLayout {
  let text = "";
  const boxes: Box[] = [];
  const missing: number[] = [];
  for (const line of groupLines(explode(items))) {
    let lineText = "";
    const lineBoxes: Box[] = [];
    for (const cl of logical(clustersOf(line))) {
      const box = { x: cl.x, y: cl.y - cl.size * 0.22, w: cl.w, h: cl.size * 1.1 };
      if (cl.text === "") {
        // A glyph without a Unicode value: noted (once per run), not written.
        const at = text.length + (text ? 1 : 0) + lineText.length;
        if (missing[missing.length - 1] !== at) missing.push(at);
        continue;
      }
      if (cl.space) {
        if (lineText !== "" && !lineText.endsWith(" ")) {
          lineText += " ";
          lineBoxes.push(box);
        }
        continue;
      }
      // NFC per letter: canonical order of stacked harakat (e.g. damma before shadda).
      const t = cl.text.normalize("NFC");
      lineText += t;
      for (let i = 0; i < t.length; i++) lineBoxes.push(box);
    }
    if (lineText.endsWith(" ")) {
      lineText = lineText.slice(0, -1);
      lineBoxes.pop();
    }
    if (lineText === "") continue;
    if (text !== "") {
      text += "\n";
      boxes.push({ ...lineBoxes[0], w: 0 });
    }
    text += lineText;
    boxes.push(...lineBoxes);
  }
  return missing.length ? { text, boxes, missing } : { text, boxes };
}

export function buildPageText(items: GlyphItem[]): string {
  return buildPageLayout(items).text;
}

/**
 * The last pages' text, per document: a file's first pages are read for its direction, then for the
 * scan check, the search, read aloud and "copy page text"; each read is a trip to pdf.js's worker.
 * Small, so a whole book's text is never held twice (the search keeps its own copy).
 */
const LAYOUTS_KEPT = 24;
const layoutCache = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageLayout>>>();

/** The text of a page with each character's box. Callers share the result: never change it. */
export function pageLayout(doc: PDFDocumentProxy, pageIndex: number): Promise<PageLayout> {
  let kept = layoutCache.get(doc);
  if (!kept) layoutCache.set(doc, (kept = new Map()));
  const hit = kept.get(pageIndex);
  if (hit) {
    // Most recently used goes last, so the oldest is the one dropped.
    kept.delete(pageIndex);
    kept.set(pageIndex, hit);
    return hit;
  }
  const p = readLayout(doc, pageIndex);
  kept.set(pageIndex, p);
  p.catch(() => kept.delete(pageIndex));
  if (kept.size > LAYOUTS_KEPT) kept.delete(kept.keys().next().value!);
  return p;
}

async function readLayout(doc: PDFDocumentProxy, pageIndex: number): Promise<PageLayout> {
  const page = await doc.getPage(pageIndex + 1);
  const tc = await page.getTextContent();
  // The search scan visits every page: don't keep them all alive, but leave the ones on screen.
  cleanupIfIdle(doc, page, pageIndex + 1);
  return buildPageLayout(tc.items.filter((it) => "str" in it) as unknown as GlyphItem[]);
}

export async function pageText(doc: PDFDocumentProxy, pageIndex: number): Promise<string> {
  return (await pageLayout(doc, pageIndex)).text;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/** `wholeWord`: a hit must not have letters or digits right before or after it. */
export type SearchOpts = { loose: boolean; caseSensitive: boolean; wholeWord?: boolean };
const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
export type Match = { page: number; start: number; end: number };

/** ة reads as ه in loose search (people type either); Arabic-Indic and Persian digits as 0–9. */
function looseExtra(c: string): string {
  if (c === "ة") return "ه";
  const code = c.charCodeAt(0);
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660);
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0);
  return c;
}

/** A page's text folded for searching, and for every folded char its index in the page's text. */
type Folded = { text: string; map: Uint32Array };
/**
 * Pages already folded, per way of folding (by the page's text): typing a query searches every
 * page again, and folding a long book letter by letter on each key was most of that work.
 * Holds one way of folding at a time.
 */
export type FoldCache = Map<string, Map<string, Folded>>;

/**
 * Folded copy of `s` plus, for every folded char, its index in `s` (4 bytes each, not a JS number
 * array). Any run of white space (a line break included) is one space, so a phrase still matches
 * where the page wraps it.
 */
function fold(s: string, opts: SearchOpts, cache?: FoldCache): Folded {
  const how = `${opts.loose ? "l" : ""}${opts.caseSensitive ? "c" : ""}`;
  const known = cache?.get(how)?.get(s);
  if (known) return known;
  let text = "";
  let map = new Uint32Array(s.length + 8);
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (/\s/.test(c)) {
      if (text.endsWith(" ")) continue;
      c = " ";
    }
    if (opts.loose) c = looseExtra(foldChar(c));
    if (!opts.caseSensitive) c = c.toLowerCase();
    if (n + c.length > map.length) {
      const grown = new Uint32Array(map.length * 2 + c.length);
      grown.set(map);
      map = grown;
    }
    for (let k = 0; k < c.length; k++) map[n++] = i;
    text += c;
  }
  const out = { text, map: map.subarray(0, n) };
  if (cache) {
    let m = cache.get(how);
    // One way of folding is kept: changing the search options lets the other go.
    if (!m) {
      cache.clear();
      cache.set(how, (m = new Map()));
    }
    m.set(s, out);
  }
  return out;
}

export function findMatches(pages: string[], query: string, opts: SearchOpts, cache?: FoldCache): Match[] {
  const q = fold(query.trim(), opts).text;
  if (!q) return [];
  const out: Match[] = [];
  pages.forEach((page, p) => {
    const { text, map } = fold(page, opts, cache);
    let from = 0;
    for (;;) {
      const at = text.indexOf(q, from);
      if (at < 0) break;
      if (opts.wholeWord && (WORD_CHAR.test(text[at - 1] ?? "") || WORD_CHAR.test(text[at + q.length] ?? ""))) {
        from = at + 1;
        continue;
      }
      let end = map[at + q.length - 1] + 1;
      if (opts.loose) while (end < page.length && isRemovable(page[end])) end++;
      out.push({ page: p, start: map[at], end });
      from = at + q.length;
    }
  });
  return out;
}

/** The words around a match: before, the match itself, after (cut with "…"). */
export function snippet(text: string, m: Match): [string, string, string] {
  const from = Math.max(0, m.start - 32);
  const to = Math.min(text.length, m.end + 32);
  const flat = (s: string) => s.replace(/\s+/g, " ");
  return [
    (from > 0 ? "…" : "") + flat(text.slice(from, m.start)),
    flat(text.slice(m.start, m.end)),
    flat(text.slice(m.end, to)) + (to < text.length ? "…" : ""),
  ];
}

/** How many matches each page has (page index → count), for the page headings of the results. */
export function matchesPerPage(results: Match[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const m of results) out.set(m.page, (out.get(m.page) ?? 0) + 1);
  return out;
}

/** The results as text, one a line: "Page 3: …before [match] after…". */
export function resultsText(results: Match[], textOf: (page: number) => string, pageName: (page: number) => string): string {
  return results
    .map((m) => {
      const [a, b, c] = snippet(textOf(m.page), m);
      return `${pageName(m.page + 1)}: ${a}[${b}]${c}`.replace(/\s+/g, " ").trim();
    })
    .join("\n");
}

/**
 * Which hit a new search shows first: the first one on or after `page` (0-based, the page being
 * read), as a browser's find does. While the scan hasn't reached past `page`, -1 (wait, don't jump
 * back to page 1); once all is scanned and nothing comes after, the first hit (it wraps around).
 */
export function firstHitFrom(results: Match[], page: number, scanned: boolean): number {
  const i = results.findIndex((m) => m.page >= page);
  if (i >= 0) return i;
  return scanned && results.length ? 0 : -1;
}
