// PDF page tools as one model: an output is a list of pages taken from source PDFs (or blank).
// Merge, split, extract, delete, rotate, reorder and insert are all "build this list".

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString, degrees, EncryptedPDFError, type PDFObject, type PDFPage } from "pdf-lib";
import { ConvertError } from "../convert/errors";
import { writeOutline, type Entry } from "./outlineEdit";

export type PageSpec = { src: number; index: number; rotate: number } | { blank: [number, number] };
export type SplitMode = { kind: "each" } | { kind: "every"; n: number } | { kind: "ranges"; text: string };

const asciiDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** "3, 1-2, 5-" → 0-based pages in the given order. null if anything is invalid or out of 1..pageCount. */
export function parseRanges(text: string, pageCount: number): number[] | null {
  const parts = asciiDigits(text)
    .split(/[,،]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const out: number[] = [];
  for (const p of parts) {
    const m = /^(\d+)\s*(?:[-–—]\s*(\d*))?$/.exec(p);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : m[2] === "" ? pageCount : Number(m[2]);
    if (a < 1 || b > pageCount || a > b) return null;
    for (let i = a; i <= b; i++) out.push(i - 1);
  }
  return out;
}

/** Page groups for split. Ranges mode: groups separated by ";" (e.g. "1-3; 4-6"). */
export function splitGroups(pageCount: number, mode: SplitMode): number[][] | null {
  if (mode.kind === "each") return Array.from({ length: pageCount }, (_, i) => [i]);
  if (mode.kind === "every") {
    const n = Math.max(1, Math.floor(mode.n));
    const groups: number[][] = [];
    for (let i = 0; i < pageCount; i += n) groups.push(Array.from({ length: Math.min(n, pageCount - i) }, (_, k) => i + k));
    return groups;
  }
  const groups: number[][] = [];
  for (const g of mode.text.split(/[;؛\n]/).filter((s) => s.trim())) {
    const pages = parseRanges(g, pageCount);
    if (!pages) return null;
    groups.push(pages);
  }
  return groups.length ? groups : null;
}

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError || /encrypted/i.test(String(e))) throw new ConvertError("protected");
    throw new ConvertError("bad-input", String(e));
  }
}

/** The destination array of a link annotation (/Dest, or a GoTo action's /D), if it is an explicit one. */
function linkDest(a: PDFDict): PDFArray | undefined {
  const d = a.lookup(PDFName.of("Dest"));
  if (d instanceof PDFArray) return d;
  const act = a.lookup(PDFName.of("A"));
  if (!(act instanceof PDFDict) || act.lookup(PDFName.of("S")) !== PDFName.of("GoTo")) return undefined;
  const to = act.lookup(PDFName.of("D"));
  return to instanceof PDFArray ? to : undefined;
}

const annotDicts = (page: PDFPage): PDFDict[] =>
  (page.node.Annots()?.asArray() ?? []).map((r) => page.doc.context.lookup(r)).filter((d): d is PDFDict => d instanceof PDFDict);

/** Stands in for a link's target page while pages are copied: "waraq-page:<source>:<index>". */
const LINK_MARK = "waraq-page:";

/**
 * Builds a new PDF from `pages`. Each source is parsed once (or passed in parsed); pages keep their own size.
 * Links to other pages point at their copy in the new file, or are dropped when that page isn't in it
 * (copied as they are, a link would bring its target page along, and through it the whole document).
 */
export async function assemble(sources: (Uint8Array | PDFDocument)[], pages: PageSpec[], opts: { outline?: Entry[] } = {}): Promise<Uint8Array> {
  const docs = new Map<number, PDFDocument>();
  const pageAt = new Map<number, Map<PDFRef, number>>();
  const placed = new Map<string, PDFRef>();
  const out = await PDFDocument.create();
  for (const spec of pages) {
    if ("blank" in spec) {
      out.addPage(spec.blank);
      continue;
    }
    let src = docs.get(spec.src);
    if (!src) {
      const s = sources[spec.src];
      src = s instanceof PDFDocument ? s : await loadPdf(s);
      docs.set(spec.src, src);
      pageAt.set(spec.src, new Map(src.getPages().map((p, i) => [p.ref, i])));
    }
    // Links' target pages are swapped for a marker while the page is copied, then put back.
    const swapped: [PDFArray, PDFObject][] = [];
    for (const a of annotDicts(src.getPage(spec.index))) {
      const dest = linkDest(a);
      const first = dest?.get(0);
      if (!dest || !(first instanceof PDFRef)) continue;
      dest.set(0, PDFString.of(`${LINK_MARK}${spec.src}:${pageAt.get(spec.src)!.get(first) ?? -1}`));
      swapped.push([dest, first]);
    }
    let page: PDFPage;
    try {
      [page] = await out.copyPages(src, [spec.index]);
    } finally {
      for (const [dest, first] of swapped) dest.set(0, first);
    }
    if (spec.rotate) page.setRotation(degrees((((page.getRotation().angle + spec.rotate) % 360) + 360) % 360));
    out.addPage(page);
    const key = `${spec.src}:${spec.index}`;
    if (!placed.has(key)) placed.set(key, page.ref);
  }
  for (const page of out.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let k = annots.size() - 1; k >= 0; k--) {
      const a = annots.lookup(k);
      const dest = a instanceof PDFDict ? linkDest(a) : undefined;
      const first = dest?.get(0);
      if (!(first instanceof PDFString) || !first.asString().startsWith(LINK_MARK)) continue;
      const to = placed.get(first.asString().slice(LINK_MARK.length));
      if (to) dest!.set(0, to);
      else annots.remove(k);
    }
  }
  if (opts.outline?.length) writeOutline(out, opts.outline);
  return out.save({ useObjectStreams: true });
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
  return (await loadPdf(bytes)).getPageCount();
}

/**
 * Parts that start at each top-level entry of the contents (`starts`: 1-based pages, any order).
 * Pages before the first entry make a part of their own. Each part is named after its entry.
 */
export function outlineGroups(entries: { page: number; title: string }[], pageCount: number): { groups: number[][]; names: string[] } {
  const firsts = new Map<number, string>();
  for (const e of entries) if (e.page >= 1 && e.page <= pageCount && !firsts.has(e.page)) firsts.set(e.page, e.title);
  const starts = [...firsts.keys()].sort((a, b) => a - b);
  if (!starts.length) return { groups: [], names: [] };
  if (starts[0] > 1) starts.unshift(1);
  const groups = starts.map((st, i) => Array.from({ length: (starts[i + 1] ?? pageCount + 1) - st }, (_, k) => st - 1 + k));
  return { groups, names: starts.map((st) => firsts.get(st) ?? "") };
}

/** A part's name made safe for a file name (no path or reserved characters, not too long). */
export function partName(title: string, fallback: string): string {
  const visible = Array.from(title, (c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  const s = visible.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).trim();
  return s.replace(/[. ]+$/, "") || fallback;
}

/**
 * Roughly how many bytes each page brings along: its content and everything its resources and
 * annotations reach (fonts and pictures shared by pages count for each of them).
 */
export function pageWeights(pdf: PDFDocument): number[] {
  return pdf.getPages().map((page) => {
    const seen = new Set<PDFObject>();
    let bytes = 0;
    const walk = (o: PDFObject | undefined) => {
      if (!o || seen.has(o)) return;
      seen.add(o);
      const v = o instanceof PDFRef ? pdf.context.lookup(o) : o;
      if (!v || (v !== o && seen.has(v))) return;
      seen.add(v);
      if (v instanceof PDFRawStream) {
        bytes += v.contents.length;
        walk(v.dict);
      } else if (v instanceof PDFStream) {
        bytes += v.getContentsSize();
        walk(v.dict);
      } else if (v instanceof PDFDict) {
        for (const [k, x] of v.entries()) if (k !== PDFName.of("Parent") && k !== PDFName.of("P")) walk(x);
      } else if (v instanceof PDFArray) for (const x of v.asArray()) walk(x);
    };
    for (const key of ["Contents", "Resources", "Annots"]) walk(page.node.get(PDFName.of(key)));
    return bytes + 200;
  });
}

/** Consecutive pages in parts whose weights add up to at most `max` (a heavier page is a part alone). */
export function sizeGroups(weights: number[], max: number): number[][] {
  const groups: number[][] = [];
  let cur: number[] = [];
  let sum = 0;
  weights.forEach((w, i) => {
    if (cur.length && sum + w > max) {
      groups.push(cur);
      cur = [];
      sum = 0;
    }
    cur.push(i);
    sum += w;
  });
  if (cur.length) groups.push(cur);
  return groups;
}

/**
 * Makes the parts of `groups`, halving any part whose file comes out bigger than `max` bytes
 * (a single page that is bigger stays as it is). `make` builds one part's file.
 */
export async function partsUnder(groups: number[][], max: number, make: (pages: number[]) => Promise<Uint8Array>): Promise<{ pages: number[]; bytes: Uint8Array }[]> {
  const out: { pages: number[]; bytes: Uint8Array }[] = [];
  const queue = [...groups];
  while (queue.length) {
    const pages = queue.shift()!;
    const bytes = await make(pages);
    if (bytes.length > max && pages.length > 1) {
      const half = Math.ceil(pages.length / 2);
      queue.unshift(pages.slice(0, half), pages.slice(half));
      continue;
    }
    out.push({ pages, bytes });
  }
  return out;
}


/** Whether item `i` repeats a file already earlier in the list (merge says so; it is still allowed). */
export const repeatsEarlier = (keys: string[], i: number): boolean => keys.indexOf(keys[i]) !== i;

/** The parts a split makes, as page ranges ("1–3, 4–6, 7"), the first `max` of them. */
export function groupsPreview(groups: number[][], max = 6): string {
  const range = (g: number[]) => {
    const parts: string[] = [];
    for (let i = 0; i < g.length; ) {
      let j = i;
      while (j + 1 < g.length && g[j + 1] === g[j] + 1) j++;
      parts.push(j > i ? `${g[i] + 1}–${g[j] + 1}` : `${g[i] + 1}`);
      i = j + 1;
    }
    return parts.join("+");
  };
  return groups.slice(0, max).map(range).join(", ") + (groups.length > max ? ", …" : "");
}
