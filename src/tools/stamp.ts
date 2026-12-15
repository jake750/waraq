// Small whole-document edits: page numbers on every page, and stripping identifying metadata.

import { PDFDict, PDFName, PDFString, StandardFonts, rgb } from "pdf-lib";
import { loadPdf } from "./pages";

export type NumberPos = "center" | "outer";
/**
 * `roman`: how many front pages are numbered i, ii, iii before 1 starts. `prefix` and `digits`
 * make Bates numbers (ABC000123): a Latin prefix and the number padded with zeros.
 */
export type NumberOpts = { pos: NumberPos; start: number; skipFirst: boolean; format: "n" | "n-of"; roman?: number; prefix?: string; digits?: number };

/** Lower-case Roman numerals (i, iv, xii). */
export function toRoman(n: number): string {
  const table: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let out = "";
  for (const [v, s] of table)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
}

/** What the standard fonts can draw of a prefix: printable Latin only. */
export const latinPrefix = (s: string) => s.replace(/[^\x20-\x7E]/g, "").slice(0, 24);

/** The label drawn on page `i` (0-based) of `count`, or null when that page gets none. */
export function pageLabel(i: number, count: number, o: NumberOpts): string | null {
  if (o.skipFirst && i === 0) return null;
  const j = i - (o.skipFirst ? 1 : 0);
  const roman = o.roman ?? 0;
  if (j < roman) return toRoman(j + 1);
  const fmt = (k: number) => latinPrefix(o.prefix ?? "") + String(k).padStart(o.digits ?? 1, "0");
  const n = o.start + j - roman;
  const last = o.start + count - 1 - (o.skipFirst ? 1 : 0) - roman;
  return o.format === "n-of" ? `${fmt(n)} / ${fmt(last)}` : fmt(n);
}

/**
 * The document's page labels (what readers show as the page number) matching the stamped
 * numbers: a page without a number, the Roman front pages, then 1, 2, 3 (or from `start`).
 */
export function labelRanges(count: number, o: NumberOpts): [number, { S?: "r" | "D"; St?: number; P?: string }][] {
  const out: [number, { S?: "r" | "D"; St?: number; P?: string }][] = [];
  let at = 0;
  if (o.skipFirst) out.push([at++, {}]);
  const roman = Math.min(o.roman ?? 0, count - at);
  if (roman > 0) out.push([at, { S: "r" }]);
  at += roman;
  const prefix = latinPrefix(o.prefix ?? "");
  // Zero padding has no page-label form: padded Bates numbers keep the reader's plain numbers.
  if (at < count) out.push([at, { S: "D", ...(o.start !== 1 && !(o.digits && o.digits > 1) ? { St: o.start } : {}), ...(prefix && !(o.digits && o.digits > 1) ? { P: prefix } : {}) }]);
  return out;
}

/** Adds page numbers at the bottom of each page (centred, or on the outer edge: right on odd pages, left on even). */
export async function numberPages(bytes: Uint8Array, o: NumberOpts): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = 10;
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const label = pageLabel(i, pages.length, o);
    if (!label) return;
    const box = page.getCropBox();
    const w = font.widthOfTextAtSize(label, size);
    const margin = Math.max(18, Math.min(36, box.height * 0.04));
    const odd = (i + 1) % 2 === 1;
    const x =
      o.pos === "center" ? box.x + (box.width - w) / 2 : odd ? box.x + box.width - margin - w : box.x + margin;
    page.drawText(label, { x, y: box.y + margin * 0.75, size, font, color: rgb(0.25, 0.25, 0.28) });
  });
  // Readers then show the same numbers (front pages as i, ii) in their page box.
  if (o.roman || o.skipFirst || o.start !== 1 || o.prefix) {
    const ctx = doc.context;
    const nums = labelRanges(pages.length, o).flatMap(([at, l]) => [
      at,
      ctx.obj({ ...(l.S ? { S: PDFName.of(l.S) } : {}), ...(l.St ? { St: l.St } : {}), ...(l.P ? { P: PDFString.of(l.P) } : {}) }),
    ]);
    doc.catalog.set(PDFName.of("PageLabels"), ctx.obj({ Nums: nums }));
  }
  return doc.save();
}

const INFO_KEYS = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate", "Trapped"];

/** Removes the document information (title, author, apps, dates) and the XMP metadata stream. */
export async function stripMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef ? doc.context.lookup(infoRef) : undefined;
  if (info instanceof PDFDict) {
    for (const k of info.keys()) info.delete(k);
    for (const k of INFO_KEYS) info.delete(PDFName.of(k));
  }
  doc.catalog.delete(PDFName.of("Metadata"));
  return doc.save();
}
