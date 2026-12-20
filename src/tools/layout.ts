// Page layout tools: change the page size, put several pages on one sheet (2 or 4 up), make a
// folded booklet, colour the paper, and replace pages with another file's. Pages are placed as
// they are displayed (crop box and rotation), scaled to fit, centred.

import { PDFArray, PDFDocument, PDFName, degrees, rgb, type PDFPage } from "pdf-lib";
import { loadPdf } from "./pages";
import { centredAt } from "./watermark";

export type Size = [number, number];
/** Paper sizes in points, portrait. */
export const PAPER: Record<"a4" | "a5" | "letter", Size> = { a4: [595.28, 841.89], a5: [419.53, 595.28], letter: [612, 792] };

/** The page as it is displayed: its size after its own turn. */
function shown(page: PDFPage): Size {
  const b = page.getCropBox();
  return page.getRotation().angle % 180 ? [b.height, b.width] : [b.width, b.height];
}

/** Draws `src` (embedded from its crop box) upright, fitted and centred in the cell. */
async function place(out: PDFDocument, target: PDFPage, src: PDFPage, cell: { x: number; y: number; w: number; h: number }, margin = 0) {
  if (!src.node.Contents()) return; // a blank page: nothing to draw
  const b = src.getCropBox();
  const emb = await out.embedPage(src, { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height });
  const [dw, dh] = shown(src);
  const s = Math.min((cell.w - margin * 2) / dw, (cell.h - margin * 2) / dh);
  const rot = src.getRotation().angle % 360;
  const [x, y] = centredAt([cell.x + cell.w / 2, cell.y + cell.h / 2], b.width * s, b.height * s, -rot);
  target.drawPage(emb, { x, y, xScale: s, yScale: s, rotate: degrees(-rot) });
}

/** Every page on new paper of `size` (portrait, or landscape for a page wider than tall), fitted and centred. */
export async function resizePages(bytes: Uint8Array, size: Size): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const out = await PDFDocument.create();
  for (const p of src.getPages()) {
    const [dw, dh] = shown(p);
    const [w, h] = dw > dh ? [size[1], size[0]] : size;
    const page = out.addPage([w, h]);
    await place(out, page, p, { x: 0, y: 0, w, h });
  }
  return out.save();
}

/** The order pages go on the sheets of a booklet folded in half: two per side, `n` padded to a multiple of 4 (-1 = blank). */
export function bookletOrder(n: number, rtl = false): number[] {
  const total = Math.ceil(n / 4) * 4;
  const at = (i: number) => (i < n ? i : -1);
  const out: number[] = [];
  for (let s = 0; s < total / 4; s++) {
    // Front: last and first; back: second and second-to-last (left, right).
    const front = [at(total - 1 - 2 * s), at(2 * s)];
    const back = [at(2 * s + 1), at(total - 2 - 2 * s)];
    // A book bound on the right (Arabic) reads from the right half first.
    out.push(...(rtl ? [front[1], front[0], back[1], back[0]] : [...front, ...back]));
  }
  return out;
}

/**
 * `per`: pages on a sheet. `paper`: print on this paper (turned to suit the grid) instead of sheets
 * the size of the pages put together. `border`: a thin frame round each page.
 */
export type Sheets = { per: 2 | 4 | 6 | 9; booklet?: boolean; rtl?: boolean; paper?: Size; border?: boolean };

/** Columns and rows for `per` pages, and whether the sheet is wider than tall for pages of `page` shape. */
export function gridFor(per: Sheets["per"], page: Size): { cols: number; rows: number; landscape: boolean } {
  const [cols, rows] = per === 2 ? [2, 1] : per === 4 ? [2, 2] : per === 6 ? [3, 2] : [3, 3];
  // Portrait pages side by side make a wide sheet; landscape pages stacked make a tall one.
  const portrait = page[1] >= page[0];
  if (per === 2) return portrait ? { cols: 2, rows: 1, landscape: true } : { cols: 1, rows: 2, landscape: false };
  if (per === 6) return portrait ? { cols, rows, landscape: true } : { cols: rows, rows: cols, landscape: false };
  return { cols, rows, landscape: !portrait };
}

/**
 * Several pages on each sheet: 2 side by side (landscape sheet the size of two pages), or 4 in a
 * grid; a booklet is 2 per side in folding order. In a right-to-left document the first page is
 * on the right.
 */
export async function nUp(bytes: Uint8Array, o: Sheets): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const pages = src.getPages();
  const out = await PDFDocument.create();
  const first = shown(pages[0]);
  const order = o.booklet ? bookletOrder(pages.length, o.rtl) : pages.map((_, i) => i);
  // A booklet is always two portrait pages side by side.
  const { cols, rows, landscape } = o.booklet ? { cols: 2, rows: 1, landscape: true } : gridFor(o.per, first);
  const [sw, sh] = o.paper ? (landscape ? [o.paper[1], o.paper[0]] : o.paper) : [first[0] * cols, first[1] * rows];
  const [cw, ch] = [sw / cols, sh / rows];
  const per = cols * rows;
  for (let k = 0; k < order.length; k += per) {
    const sheet = out.addPage([sw, sh]);
    for (let c = 0; c < per; c++) {
      const i = order[k + c];
      if (i === undefined || i < 0) continue;
      const col = c % cols;
      const row = Math.floor(c / cols);
      // Booklet order already holds the side; otherwise fill from the reading side.
      const x = (o.rtl && !o.booklet ? cols - 1 - col : col) * cw;
      const cell = { x, y: sh - (row + 1) * ch, w: cw, h: ch };
      const margin = Math.min(cw, ch) * 0.02;
      await place(out, sheet, pages[i], cell, margin);
      if (o.border) {
        // The frame hugs the page as placed (fitted and centred in its cell).
        const [dw, dh] = shown(pages[i]);
        const s = Math.min((cw - margin * 2) / dw, (ch - margin * 2) / dh);
        const [fw, fh] = [dw * s, dh * s];
        sheet.drawRectangle({ x: cell.x + (cw - fw) / 2, y: cell.y + (ch - fh) / 2, width: fw, height: fh, borderWidth: 0.5, borderColor: rgb(0.55, 0.55, 0.6) });
      }
    }
  }
  return out.save();
}

export type Rgb = [number, number, number];

/** Paints the paper of every page in `color`, under what is already on it. */
export async function pageBackground(bytes: Uint8Array, color: Rgb): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const ctx = doc.context;
  const f = (n: number) => +n.toFixed(4);
  for (const page of doc.getPages()) {
    const b = page.getMediaBox();
    const paint = ctx.register(ctx.stream(`q ${color.map(f).join(" ")} rg ${f(b.x)} ${f(b.y)} ${f(b.width)} ${f(b.height)} re f Q`));
    const raw = page.node.get(PDFName.of("Contents"));
    const resolved = raw && ctx.lookup(raw);
    const list = resolved instanceof PDFArray ? resolved.asArray() : raw ? [raw] : [];
    page.node.set(PDFName.of("Contents"), ctx.obj([paint, ...list]));
  }
  return doc.save();
}

/**
 * Replaces `count` pages starting at `at` (0-based) with every page of `other`. The document keeps
 * its own outline, forms and everything else; only those pages change.
 */
export async function replacePages(bytes: Uint8Array, other: Uint8Array, at: number, count: number): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const add = await loadPdf(other);
  const n = doc.getPageCount();
  if (at < 0 || at >= n) throw new Error("bad-range");
  const gone = Math.min(count, n - at);
  for (let k = 0; k < gone; k++) doc.removePage(at);
  const copied = await doc.copyPages(add, add.getPageIndices());
  copied.forEach((p, k) => doc.insertPage(at + k, p));
  return doc.save();
}
