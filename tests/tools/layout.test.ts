import { PDFDocument, degrees } from "pdf-lib";
import { bookletOrder, nUp, pageBackground, PAPER, replacePages, resizePages } from "../../src/tools/layout";
import { openPdf } from "../../src/pdf/openPdf";
import { pageText } from "../../src/text/search";

async function book(n: number, size: [number, number] = [300, 400], label = "P") {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < n; i++) pdf.addPage(size).drawText(`${label}${i + 1}`, { x: 20, y: 20, size: 20 });
  return pdf.save();
}
const sizes = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);
const texts = async (b: Uint8Array) => {
  const d = await openPdf(b);
  const out: string[] = [];
  for (let i = 0; i < d.numPages; i++) out.push((await pageText(d, i)).replace(/\s+/g, " ").trim());
  return out;
};

test("booklet order folds 8 pages onto 2 sheets, blank pages padding to 4", () => {
  expect(bookletOrder(8)).toEqual([7, 0, 1, 6, 5, 2, 3, 4]);
  expect(bookletOrder(5)).toEqual([-1, 0, 1, -1, -1, 2, 3, 4]);
  expect(bookletOrder(4, true)).toEqual([0, 3, 2, 1]);
});

test("pages are resized onto new paper, landscape pages kept landscape", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  pdf.addPage([400, 300]);
  pdf.addPage([300, 400]).setRotation(degrees(90));
  expect(await sizes(await resizePages(await pdf.save(), PAPER.a4))).toEqual([
    [595, 842],
    [842, 595],
    [842, 595],
  ]);
});

test("2 and 4 per sheet, and a booklet, keep every page's words in order", async () => {
  const two = await nUp(await book(3), { per: 2 });
  expect(await sizes(two)).toEqual([
    [600, 400],
    [600, 400],
  ]);
  expect(await texts(two)).toEqual(["P1 P2", "P3"]);
  const four = await nUp(await book(5), { per: 4 });
  expect((await texts(four)).length).toBe(2);
  const booklet = await nUp(await book(4), { per: 2, booklet: true });
  expect(await texts(booklet)).toEqual(["P4 P1", "P2 P3"]);
});

test("page colour goes under the page, replace swaps pages and keeps the rest", async () => {
  const coloured = await pageBackground(await book(2), [1, 0.95, 0.8]);
  expect(await texts(coloured)).toEqual(["P1", "P2"]);
  const out = await replacePages(await book(4), await book(2, [300, 400], "N"), 1, 2);
  expect(await texts(out)).toEqual(["P1", "N1", "N2", "P4"]);
});

import { gridFor } from "../../src/tools/layout";

test("pages a sheet: grids and paper direction follow the pages' shape", () => {
  expect(gridFor(2, [595, 842])).toEqual({ cols: 2, rows: 1, landscape: true });
  expect(gridFor(2, [842, 595])).toEqual({ cols: 1, rows: 2, landscape: false });
  expect(gridFor(6, [595, 842])).toEqual({ cols: 3, rows: 2, landscape: true });
  expect(gridFor(9, [595, 842])).toEqual({ cols: 3, rows: 3, landscape: false });
});

test("several pages on A4 paper, with frames", async () => {
  const out = await nUp(await book(7), { per: 6, paper: PAPER.a4, border: true });
  const doc = await PDFDocument.load(out);
  expect(doc.getPageCount()).toBe(2);
  const { width, height } = doc.getPage(0).getSize();
  expect([Math.round(width), Math.round(height)]).toEqual([842, 595]);
});
