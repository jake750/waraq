// Snapshot: a part of a page, chosen by dragging over it, as a sharp PNG. The part is drawn again
// from the PDF (not taken from the screen), so it is crisp at any zoom and in its own colours.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageCanvas } from "../pdf/pageCanvas";

export type Box = { x: number; y: number; w: number; h: number };
/** A part of a page as fractions of its width and height (0..1), as shown on screen. */
export type Part = { fx: number; fy: number; fw: number; fh: number };

/** The part of `page` (a box on screen) that `sel` covers, or null when it misses or is too small. */
export function partOf(sel: Box, page: Box, min = 8): Part | null {
  const x0 = Math.max(sel.x, page.x);
  const y0 = Math.max(sel.y, page.y);
  const x1 = Math.min(sel.x + sel.w, page.x + page.w);
  const y1 = Math.min(sel.y + sel.h, page.y + page.h);
  if (x1 - x0 < min || y1 - y0 < min) return null;
  return { fx: (x0 - page.x) / page.w, fy: (y0 - page.y) / page.h, fw: (x1 - x0) / page.w, fh: (y1 - y0) / page.h };
}

/** A box from two corners, in any order. */
export const boxOf = (a: [number, number], b: [number, number]): Box => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });

/** How much to scale the page so the part comes out about `target` pixels wide, within the canvas limits. */
export function snapScale(pageW: number, pageH: number, part: Part, target = 2000): number {
  const want = target / (pageW * part.fw);
  return Math.max(1, Math.min(4, want, Math.sqrt(40e6 / (pageW * pageH))));
}

/** Draws `part` of page `n` (turned by `turn` degrees on screen) as a PNG. */
export async function renderPart(doc: PDFDocumentProxy, n: number, part: Part, turn: number): Promise<Blob> {
  const page = await doc.getPage(n);
  const rotation = (page.rotate + turn) % 360;
  const unit = page.getViewport({ scale: 1, rotation });
  const vp = page.getViewport({ scale: snapScale(unit.width, unit.height, part), rotation });
  // Only the part is drawn (the page shifted under it), not the whole page at this scale and then
  // cut: a small part of a big page used to cost a bitmap of up to 40 MP.
  const r = partPixels(vp.width, vp.height, part);
  const out = pageCanvas();
  out.width = r.w;
  out.height = r.h;
  try {
    await page.render({ canvas: out, viewport: vp, transform: [1, 0, 0, 1, -r.x, -r.y] }).promise;
    return await new Promise<Blob>((ok, no) => out.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
  } finally {
    out.width = out.height = 0;
  }
}

/** Where `part` sits in a page drawn `w`×`h` pixels: whole pixels, at least one each way. */
export function partPixels(w: number, h: number, part: Part): { x: number; y: number; w: number; h: number } {
  const [x, y, pw, ph] = [part.fx * Math.ceil(w), part.fy * Math.ceil(h), part.fw * Math.ceil(w), part.fh * Math.ceil(h)].map(Math.round);
  return { x, y, w: Math.max(1, pw), h: Math.max(1, ph) };
}
