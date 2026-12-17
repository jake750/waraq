// Redaction: what is under a black box is gone from the file, not only hidden. The page's own
// glyphs in the box are taken out of its content, comments and links over it are deleted, and the
// box is painted into the page. Where that can't be done exactly (a picture under the box, text
// drawn inside a group, a content stream we can't follow, or text still found there afterwards),
// the whole page is replaced by a picture of itself with the box on it, so nothing survives.

import { PDFArray, PDFDict, PDFName, PDFNumber, rgb, type PDFDocument, type PDFPage } from "pdf-lib";
import { loadPdf } from "../tools/pages";
import { openPdf } from "../pdf/openPdf";
import { drawnObjects, pageContent, removePageText } from "./unprint";
import { isolate } from "./write";
import type { Rect } from "./marks";

const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Text items (pdf.js, user space) with any character's middle inside one of `areas`. */
export function textInAreas(items: { str: string; transform: number[]; width: number }[], areas: Rect[]): boolean {
  return items.some((it) => {
    const n = [...it.str.trim()].length;
    if (!n) return false;
    const [a, b, , , e, f] = it.transform;
    const len = Math.hypot(a, b) || 1;
    for (let k = 0; k < n; k++) {
      const t = (it.width * (k + 0.5)) / n;
      const x = e + (a / len) * t;
      const y = f + (b / len) * t + Math.hypot(it.transform[2], it.transform[3]) * 0.3;
      if (areas.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return true;
    }
    return false;
  });
}

const rectOf = (arr: PDFArray | undefined): Rect | null => {
  const v = arr?.asArray().map((o) => (o instanceof PDFNumber ? o.asNumber() : NaN));
  if (!v || v.length !== 4 || v.some(isNaN)) return null;
  return { x: Math.min(v[0], v[2]), y: Math.min(v[1], v[3]), w: Math.abs(v[2] - v[0]), h: Math.abs(v[3] - v[1]) };
};

/** Deletes the page's annotations (comments, links, form fields) that touch `areas`. */
function dropAnnots(page: PDFPage, areas: Rect[]) {
  const annots = page.node.Annots();
  if (!annots) return;
  for (let k = annots.size() - 1; k >= 0; k--) {
    const a = annots.lookupMaybe(k, PDFDict);
    const r = rectOf(a?.lookupMaybe(PDFName.of("Rect"), PDFArray));
    if (!r || areas.some((x) => meets(x, r))) annots.remove(k);
  }
}

/** True when a form field's box on a page being redacted touches its areas. */
function fieldsUnder(doc: PDFDocument, areas: Map<number, Rect[]>): boolean {
  const pages = doc.getPages();
  for (const [i, list] of areas) {
    const annots = pages[i]?.node.Annots();
    if (!annots) continue;
    for (let k = 0; k < annots.size(); k++) {
      const a = annots.lookupMaybe(k, PDFDict);
      if (a?.get(PDFName.of("Subtype"))?.toString() !== "/Widget") continue;
      const r = rectOf(a.lookupMaybe(PDFName.of("Rect"), PDFArray));
      if (!r || list.some((x) => meets(x, r))) return true;
    }
  }
  return false;
}

export type Rasterize = (bytes: Uint8Array, pageIndex: number) => Promise<Uint8Array>;

/**
 * Redacts `areas` (user space, per page index). `rasterize` draws a page, upright (its own turn
 * left out), as a JPEG; it is used for pages that can't be cleaned exactly.
 * Returns the new file and the pages that became pictures.
 */
export async function redactPdf(bytes: Uint8Array, areas: Map<number, Rect[]>, rasterize: Rasterize): Promise<{ bytes: Uint8Array; pictured: number[] }> {
  const doc = await loadPdf(bytes.slice());
  const pages = doc.getPages();
  const unsafe = new Set<number>();
  // A field under a box: the form becomes page content first (its text then sits in groups,
  // which the check below catches), so no field keeps the value.
  if (fieldsUnder(doc, areas)) {
    try {
      doc.getForm().flatten();
    } catch {
      for (const i of areas.keys()) unsafe.add(i);
    }
  }
  for (const [i, list] of areas) {
    const page = pages[i];
    if (!page || !list.length) continue;
    dropAnnots(page, list);
    // A page's stored thumbnail is a small picture of it as it was, words under the boxes included.
    page.node.delete(PDFName.of("Thumb"));
    try {
      removePageText(doc, page, list);
    } catch {
      unsafe.add(i);
    }
    const src = pageContent(doc, page);
    if (src === null || drawnObjects(src).some((o) => !o.box || list.some((r) => meets(r, o.box!)))) unsafe.add(i);
    // The boxes go where the editor showed them, whatever state the page's own drawing leaves behind.
    isolate(doc, page);
    for (const r of list) page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(0, 0, 0) });
  }
  let out = await doc.save();

  // Check what a reader would find: any text still inside a box sends its page to a picture.
  const check = await openPdf(out);
  try {
    for (const [i, list] of areas) {
      if (unsafe.has(i) || !list.length) continue;
      const tc = await (await check.getPage(i + 1)).getTextContent();
      if (textInAreas(tc.items as { str: string; transform: number[]; width: number }[], list)) unsafe.add(i);
    }
  } finally {
    await check.loadingTask.destroy();
  }
  if (!unsafe.size) return { bytes: out, pictured: [] };

  const pictured = [...unsafe].sort((a, b) => a - b);
  const shots = new Map<number, Uint8Array>();
  for (const i of pictured) shots.set(i, await rasterize(out, i));
  const doc2 = await loadPdf(out);
  const pages2 = doc2.getPages();
  for (const i of pictured) {
    const page = pages2[i];
    const img = await doc2.embedJpg(shots.get(i)!);
    const { x, y, width, height } = page.getCropBox();
    // The same page object keeps its place (links and the outline still point at it), with only the picture on it.
    page.node.delete(PDFName.of("Annots"));
    page.node.set(PDFName.of("Resources"), doc2.context.obj({ XObject: { Im0: img.ref } }));
    const content = `q ${width} 0 0 ${height} ${x} ${y} cm /Im0 Do Q`;
    page.node.set(PDFName.of("Contents"), doc2.context.register(doc2.context.flateStream(content)));
  }
  out = await doc2.save();
  return { bytes: out, pictured };
}
