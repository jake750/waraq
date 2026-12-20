// Small whole-document edits: page numbers on every page, and stripping identifying metadata.

import { PDFDict, PDFName, PDFString, StandardFonts, degrees, rgb } from "pdf-lib";
import { loadPdf } from "./pages";
import { displayedToUser } from "./watermark";
import { isolate } from "../editor/write";

export type NumberPos = "center" | "outer";
/**
 * `roman`: how many front pages are numbered i, ii, iii before 1 starts. `prefix` and `digits`
 * make Bates numbers (ABC000123): a Latin prefix and the number padded with zeros.
 */
export type NumberOpts = {
  pos: NumberPos;
  start: number;
  skipFirst: boolean;
  /** 1 · 1 / 12 · Page 1 · - 1 - */
  format: "n" | "n-of" | "page" | "dash";
  roman?: number;
  prefix?: string;
  digits?: number;
  /** Top or bottom of the page (bottom when left out). */
  edge?: "top" | "bottom";
  /** Type size in points (10 when left out). */
  size?: number;
  /** Only these pages (0-based) get a number; the others keep their place in the count. */
  only?: number[];
};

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
  if (o.format === "n-of") return `${fmt(n)} / ${fmt(last)}`;
  if (o.format === "page") return `Page ${fmt(n)}`;
  if (o.format === "dash") return `- ${fmt(n)} -`;
  return fmt(n);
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

/**
 * Adds page numbers at the bottom of each page as it is shown (centred, or on the outer edge: right
 * on odd pages, left on even), upright on a page turned by its /Rotate.
 */
export async function numberPages(bytes: Uint8Array, o: NumberOpts): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const size = Math.min(24, Math.max(6, o.size ?? 10));
  const only = o.only && new Set(o.only);
  const pages = doc.getPages();
  pages.forEach((page, i) => {
    const label = pageLabel(i, pages.length, o);
    if (!label || (only && !only.has(i))) return;
    const box = page.getCropBox();
    const rot = page.getRotation().angle;
    const [W, H] = rot % 180 ? [box.height, box.width] : [box.width, box.height];
    const w = font.widthOfTextAtSize(label, size);
    const margin = Math.max(18, Math.min(36, H * 0.04));
    const odd = (i + 1) % 2 === 1;
    // Where the label starts on the page as shown (from its top-left), then in the page's own space.
    const dx = o.pos === "center" ? (W - w) / 2 : odd ? W - margin - w : margin;
    // The baseline: three quarters of the margin from the bottom, or as far from the top plus the type.
    const [x, y] = displayedToUser(box, rot, dx, o.edge === "top" ? margin * 0.75 + size * 0.8 : H - margin * 0.75);
    isolate(doc, page);
    page.drawText(label, { x, y, size, font, color: rgb(0.25, 0.25, 0.28), rotate: degrees(rot) });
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

/** What `sanitizePdf` found (or took out), by kind. `details`: document information entries and the XMP stream. */
export type Sanitized = { details: number; scripts: number; files: number; actions: number; comments: number; links: number; bookmarks: number };
/**
 * What to take out. `scripts` also takes the automatic actions (on opening, on events, opening
 * other files, sending data). Comments, links and bookmarks are part of the content: off unless asked.
 */
export type SanitizeOpts = { details?: boolean; scripts?: boolean; files?: boolean; comments?: boolean; links?: boolean; bookmarks?: boolean };

const ACTIVE = new Set(["JavaScript", "Launch", "ImportData", "SubmitForm", "GoToR", "GoToE", "Rendition", "Sound", "Movie", "RichMediaExecute"]);
/** Annotations a reader lists as comments and markup (their pop-up notes go with them). */
const COMMENTS = new Set(["Text", "FreeText", "Line", "Square", "Circle", "Polygon", "PolyLine", "Highlight", "Underline", "Squiggly", "StrikeOut", "Stamp", "Caret", "Ink", "Sound", "Redact"]);

/** Entries in the outline (bookmarks), counted through First and Next. */
function outlineCount(outlines: unknown): number {
  let n = 0;
  const seen = new Set<unknown>();
  const walk = (item: unknown, depth: number) => {
    while (item instanceof PDFDict && !seen.has(item) && depth < 50 && n < 100000) {
      seen.add(item);
      n++;
      walk(item.lookup(PDFName.of("First")), depth + 1);
      item = item.lookup(PDFName.of("Next"));
    }
  };
  if (outlines instanceof PDFDict) walk(outlines.lookup(PDFName.of("First")), 0);
  return n;
}

/**
 * Removes what can act or hide in a PDF: its details (`stripMetadata`), scripts and automatic
 * actions, attached files, and, when asked, comments, links and bookmarks. Links to pages and web
 * addresses stay unless `links`; the pages look the same. `found` counts everything that was there,
 * so a call with no options is a look at the file.
 */
export async function sanitizePdf(bytes: Uint8Array, o: SanitizeOpts = { details: true, scripts: true, files: true }): Promise<{ bytes: Uint8Array; removed: Sanitized; found: Sanitized }> {
  const doc = await loadPdf(bytes);
  const zero = (): Sanitized => ({ details: 0, scripts: 0, files: 0, actions: 0, comments: 0, links: 0, bookmarks: 0 });
  const [found, removed] = [zero(), zero()];
  const on = (kind: keyof Sanitized) => !!(kind === "actions" ? o.scripts : o[kind]);
  /** Counts `key` of `d` under `kind`, and deletes it when that kind is being taken out. */
  const drop = (d: PDFDict, key: string, kind: keyof Sanitized) => {
    if (!d.has(PDFName.of(key))) return;
    found[kind]++;
    if (!on(kind)) return;
    d.delete(PDFName.of(key));
    removed[kind]++;
  };
  const cat = doc.catalog;
  // Details: the information dictionary's entries and the XMP stream.
  const infoRef = doc.context.trailerInfo.Info;
  const info = infoRef ? doc.context.lookup(infoRef) : undefined;
  const infoKeys = info instanceof PDFDict ? info.keys().filter((k) => !!String(info.lookup(k) ?? "").replace(/[()<>]/g, "").trim()).length : 0;
  found.details = infoKeys + (cat.has(PDFName.of("Metadata")) ? 1 : 0);
  if (o.details) {
    if (info instanceof PDFDict) for (const k of info.keys()) info.delete(k);
    cat.delete(PDFName.of("Metadata"));
    cat.delete(PDFName.of("PieceInfo"));
    removed.details = found.details;
  }
  const names = cat.lookup(PDFName.of("Names"));
  if (names instanceof PDFDict) {
    drop(names, "JavaScript", "scripts");
    drop(names, "EmbeddedFiles", "files");
  }
  drop(cat, "OpenAction", "actions");
  drop(cat, "AA", "actions");
  found.bookmarks = outlineCount(cat.lookup(PDFName.of("Outlines")));
  if (o.bookmarks && found.bookmarks) {
    cat.delete(PDFName.of("Outlines"));
    if (cat.lookup(PDFName.of("PageMode"))?.toString() === "/UseOutlines") cat.set(PDFName.of("PageMode"), PDFName.of("UseNone"));
    removed.bookmarks = found.bookmarks;
  }
  const actionKind = (a: unknown): string => {
    const s = a instanceof PDFDict ? a.lookup(PDFName.of("S")) : undefined;
    return s instanceof PDFName ? s.decodeText() : "";
  };
  for (const page of doc.getPages()) {
    const node = page.node;
    drop(node, "AA", "actions");
    if (o.details) {
      node.delete(PDFName.of("PieceInfo"));
      node.delete(PDFName.of("Thumb"));
    }
    const annots = node.Annots();
    if (!annots) continue;
    const keep = [];
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i);
      const annot = annots.lookup(i);
      if (!(annot instanceof PDFDict)) continue;
      const sub = annot.lookup(PDFName.of("Subtype"));
      const kind = sub instanceof PDFName ? sub.decodeText() : "";
      const as: keyof Sanitized | null = kind === "FileAttachment" ? "files" : kind === "Link" ? "links" : COMMENTS.has(kind) ? "comments" : null;
      if (as) found[as]++;
      if (as && on(as)) {
        removed[as]++;
        continue;
      }
      if (kind === "Popup" && o.comments) continue;
      drop(annot, "AA", "actions");
      const act = actionKind(annot.lookup(PDFName.of("A")));
      if (ACTIVE.has(act)) drop(annot, "A", act === "JavaScript" ? "scripts" : "actions");
      keep.push(ref);
    }
    node.set(PDFName.of("Annots"), doc.context.obj(keep));
  }
  // Form fields can carry scripts too (calculations, formatting, button presses).
  const form = cat.lookup(PDFName.of("AcroForm"));
  if (form instanceof PDFDict) {
    drop(form, "XFA", "scripts");
    for (const [, obj] of doc.context.enumerateIndirectObjects()) if (obj instanceof PDFDict && obj.has(PDFName.of("FT"))) drop(obj, "AA", "scripts");
  }
  return { bytes: await doc.save(), removed, found };
}

/** The first few labels as they will be drawn ("— · 1 / 12 · 2 / 12 …"), so the choices can be checked before saving. */
export function numbersPreview(count: number, o: NumberOpts, shown = 3): string {
  const n = Math.min(count, shown);
  const labels = Array.from({ length: n }, (_, i) => pageLabel(i, count, o) ?? "—");
  return labels.join(" · ") + (count > n ? " …" : "");
}
