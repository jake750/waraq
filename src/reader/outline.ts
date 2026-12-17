import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageLayout, type PageLayout } from "../text/search";
import { matchWords } from "../text/fold";

/** `top`: where on the page the entry points, in PDF user space (y up), when the file says. */
export type OutlineItem = { title: string; page: number /* 1-based */; depth: number; top?: number };

type RawNode = { title: string; dest: string | unknown[] | null; items: RawNode[] };

export async function pageOf(doc: PDFDocumentProxy, dest: RawNode["dest"]): Promise<number | null> {
  return (await destOf(doc, dest))?.page ?? null;
}

/**
 * The height on the page an explicit destination points at (PDF user space), when it gives one:
 * [page, /XYZ, left, top, zoom], [page, /FitH or /FitBH, top], [page, /FitR, left, bottom, right, top].
 */
export function destTop(explicit: unknown[]): number | undefined {
  const kind = (explicit[1] as { name?: string } | null)?.name;
  const at = kind === "XYZ" ? explicit[3] : kind === "FitH" || kind === "FitBH" ? explicit[2] : kind === "FitR" ? explicit[5] : undefined;
  return typeof at === "number" && Number.isFinite(at) ? at : undefined;
}

/** The page (1-based) a destination goes to, and the height on it when it names one. */
export async function destOf(doc: PDFDocumentProxy, dest: RawNode["dest"]): Promise<{ page: number; top?: number } | null> {
  try {
    const explicit = typeof dest === "string" ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || explicit.length === 0) return null;
    const target = explicit[0];
    const page = typeof target === "number" ? target + 1 : (await doc.getPageIndex(target as Parameters<PDFDocumentProxy["getPageIndex"]>[0])) + 1;
    const top = destTop(explicit);
    return top === undefined ? { page } : { page, top };
  } catch {
    return null;
  }
}

/** Table of contents as a flat list; entries whose destination can't be resolved are dropped. */
export async function flattenOutline(doc: PDFDocumentProxy): Promise<OutlineItem[]> {
  const root = (await doc.getOutline()) as RawNode[] | null;
  const out: OutlineItem[] = [];
  const walk = async (nodes: RawNode[], depth: number) => {
    for (const node of nodes) {
      const to = await destOf(doc, node.dest);
      // Titles can carry line breaks and runs of spaces from the writing program.
      if (to) out.push({ title: node.title.replace(/\s+/g, " ").trim(), depth, ...to });
      if (node.items?.length) await walk(node.items, depth + 1);
    }
  };
  if (root) await walk(root, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Contents built from headings, for the many PDFs that carry no outline
// ---------------------------------------------------------------------------

type Line = { text: string; size: number; y: number };

/** The lines of a page with the font size of each (a box is 1.1 × the size, see `buildPageLayout`). */
function linesOf(l: PageLayout): Line[] {
  const out: Line[] = [];
  let start = 0;
  for (let i = 0; i <= l.text.length; i++) {
    if (i < l.text.length && l.text[i] !== "\n") continue;
    let size = 0;
    for (let k = start; k < i; k++) size = Math.max(size, l.boxes[k]?.h ?? 0);
    const text = l.text.slice(start, i).trim();
    if (text) out.push({ text, size: Math.round((size / 1.1) * 2) / 2, y: l.boxes[start]?.y ?? 0 });
    start = i + 1;
  }
  return out;
}

const HEADING_MAX_CHARS = 120;
const MAX_HEADING_LINES = 2;

/**
 * Headings found by size: lines set clearly larger than the body text (the size most letters use),
 * short, with a letter in them, and not repeated on many pages (running heads). Lines of one heading
 * that wraps are joined. The largest sizes become the top levels (at most three).
 */
export function headingsFromLayouts(pages: PageLayout[]): OutlineItem[] {
  const perPage = pages.map(linesOf);
  const weight = new Map<number, number>();
  for (const ls of perPage) for (const l of ls) weight.set(l.size, (weight.get(l.size) ?? 0) + l.text.length);
  let body = 0;
  let most = -1;
  for (const [s, n] of weight) if (n > most || (n === most && s < body)) [body, most] = [s, n];
  if (!body) return [];

  const found: { text: string; size: number; page: number; top: number }[] = [];
  perPage.forEach((ls, p) => {
    // Runs of big lines set close together (same size, at most 1.6 × the size apart) are one block.
    // A block of one or two lines is a heading (wrapped); a longer one is a paragraph set large.
    let block: Line[] = [];
    const close = () => {
      const text = block.map((l) => l.text).join(" ");
      if (block.length && block.length <= MAX_HEADING_LINES && text.length <= HEADING_MAX_CHARS)
        found.push({ text, size: block[0].size, page: p + 1, top: Math.round(block[0].y + block[0].size * 1.1) });
      block = [];
    };
    for (const l of ls) {
      const big = l.size >= body * 1.2 && l.text.length <= HEADING_MAX_CHARS && /\p{L}/u.test(l.text);
      if (!big) {
        close();
        continue;
      }
      const last = block[block.length - 1];
      if (last && (last.size !== l.size || Math.abs(last.y - l.y) > l.size * 1.6)) close();
      block.push(l);
    }
    close();
  });

  const seen = new Map<string, number>();
  for (const h of found) seen.set(h.text, (seen.get(h.text) ?? 0) + 1);
  const kept = found.filter((h) => (seen.get(h.text) ?? 0) < 3 || pages.length < 3);
  // Too many "headings" means the big text is the body itself (a slide deck, a poster): not a contents.
  if (!kept.length || kept.length > Math.max(12, pages.length * 6)) return [];
  const levels = [...new Set(kept.map((h) => h.size))].sort((a, b) => b - a);
  // `top`: just over the heading's first line, so a jump lands on it rather than the page's top.
  return kept.map((h) => ({ title: h.text, page: h.page, depth: Math.min(2, levels.indexOf(h.size)), top: h.top }));
}

/** Pages read for headings at most; a long book is still listed up to there. */
export const HEADING_PAGES = 400;

/** Headings found in the text, for a document without an outline. Rejects once `alive()` is false. */
export async function headingOutline(doc: PDFDocumentProxy, read = pageLayout, alive: () => boolean = () => true): Promise<OutlineItem[]> {
  const pages: PageLayout[] = [];
  const n = Math.min(doc.numPages, HEADING_PAGES);
  for (let i = 0; i < n; i++) {
    if (!alive()) throw new Error("cancelled");
    pages.push(await read(doc, i).catch(() => ({ text: "", boxes: [] })));
  }
  return headingsFromLayouts(pages);
}

/**
 * The entries the contents panel shows: with `topOnly`, only the top-level chapters (plus the
 * entry you're in, so where you are stays visible); with a `query`, the entries whose title has
 * every word of it (hamza and diacritics ignored). Indexes into `items` come back with each entry.
 */
export function shownOutline(items: OutlineItem[], o: { topOnly: boolean; query: string; here: number }): { item: OutlineItem; i: number }[] {
  const q = o.query.trim();
  return items
    .map((item, i) => ({ item, i }))
    .filter(({ item, i }) => (q ? matchWords(q, item.title) : !o.topOnly || item.depth === 0 || i === o.here));
}
