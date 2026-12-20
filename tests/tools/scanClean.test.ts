import { PDFDocument } from "pdf-lib";
import { cleanPage, cleanedPdf, estimateSkew, levelsOf, otsu, packBits, rotateGray } from "../../src/tools/scanClean";
import { openPdf } from "../../src/pdf/openPdf";

/** A grey page with dark text lines, tilted by `deg`. */
function page(w: number, h: number, deg: number, paper = 230, ink = 40): Uint8Array {
  const g = new Uint8Array(w * h).fill(paper);
  for (let line = 0; line < 12; line++) {
    const y0 = 60 + line * 40;
    for (let y = y0; y < y0 + 10; y++) for (let x = 60; x < w - 60; x++) if ((x >> 3) % 3) g[y * w + x] = ink;
  }
  return rotateGray(g, w, h, deg);
}

test("the tilt of a page is found and taken out", () => {
  const [w, h] = [600, 600];
  for (const deg of [0, 2, -3.4]) {
    // Turning the page by deg tilts its lines by -deg.
    expect(estimateSkew(page(w, h, deg), w, h)).toBeCloseTo(-deg, 0);
  }
  const straight = rotateGray(page(w, h, 2), w, h, estimateSkew(page(w, h, 2), w, h));
  expect(Math.abs(estimateSkew(straight, w, h))).toBeLessThan(0.5);
  // A blank page has nothing to measure.
  expect(estimateSkew(new Uint8Array(w * h).fill(250), w, h)).toBe(0);
});

test("levels, threshold and packed bits", () => {
  const g = page(200, 600, 0, 200, 90);
  const [lo, hi] = levelsOf(g);
  expect(lo).toBe(90);
  expect(hi).toBeLessThan(200);
  const t = otsu(g);
  expect(t).toBeGreaterThanOrEqual(90);
  expect(t).toBeLessThan(200);
  expect([...packBits(new Uint8Array([0, 255, 255, 0, 0, 0, 0, 0, 255]), 9, 1, 128)]).toEqual([0b01100000, 0b10000000]);
  expect([...packBits(new Uint8Array([128, 129]), 2, 1, 128)]).toEqual([0b01000000]);
});

test("a black-and-white page makes a small PDF that opens", async () => {
  const [w, h] = [400, 560];
  const g = page(w, h, 1.5);
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < g.length; i++) rgba.set([g[i], g[i], g[i], 255], i * 4);
  const done = await cleanPage({ rgba, w, h }, { mode: "bw", straighten: true }, async () => new Uint8Array());
  expect(done.kind).toBe("bits");
  expect(done.skew).toBeCloseTo(-1.5, 0);
  const bytes = await cleanedPdf([{ page: done, size: [288, 403] }]);
  expect(bytes.length).toBeLessThan(20000);
  const doc = await openPdf(bytes);
  expect(doc.numPages).toBe(1);
  expect((await PDFDocument.load(bytes)).getPage(0).getSize()).toEqual({ width: 288, height: 403 });
});

import { clearEdges, isBlank } from "../../src/tools/scanClean";

test("a blank side is found, a page with a line of text is not", () => {
  const w = 200;
  const g = new Uint8Array(w * w).fill(250);
  // A dark scanner band on the left edge does not count as ink.
  for (let y = 0; y < w; y++) for (let x = 0; x < 6; x++) g[y * w + x] = 0;
  expect(isBlank(g, w, w)).toBe(true);
  for (let x = 40; x < 160; x++) for (let y = 98; y < 102; y++) g[y * w + x] = 10;
  expect(isBlank(g, w, w)).toBe(false);
});

test("dark bands touching the edge turn white; ink inside the page stays", () => {
  const w = 100;
  const g = new Uint8Array(w * w).fill(255);
  for (let y = 0; y < w; y++) for (let x = 0; x < 5; x++) g[y * w + x] = 0; // scanner band
  g[50 * w + 50] = 0; // a dot of ink in the middle
  // A dark stroke from the edge deep into the page is only cleared within the band.
  for (let x = 95; x < 100; x++) g[30 * w + x] = 0;
  for (let x = 40; x < 95; x++) g[30 * w + x] = 0;
  const n = clearEdges(g, w, w);
  expect(n).toBeGreaterThan(500);
  expect(g[10 * w + 2]).toBe(255);
  expect(g[50 * w + 50]).toBe(0);
  expect(g[30 * w + 50]).toBe(0);
});
