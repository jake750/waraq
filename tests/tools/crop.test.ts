import { PDFDocument, degrees } from "pdf-lib";
import { cropPdf, cropRect, emptyMargins } from "../../src/tools/crop";

const box = { x: 0, y: 0, width: 600, height: 800 };

test("margins come off the displayed page's edges, for every page turn", () => {
  const m = { top: 0.1, right: 0, bottom: 0, left: 0 };
  // Upright: the top of the page.
  expect(cropRect(box, 0, m)).toEqual({ x: 0, y: 0, width: 600, height: 720 });
  // Turned a quarter clockwise, the displayed top is the page's left edge.
  expect(cropRect(box, 90, m)).toEqual({ x: 60, y: 0, width: 540, height: 800 });
  expect(cropRect(box, 180, m)).toEqual({ x: 0, y: 80, width: 600, height: 720 });
  expect(cropRect(box, 270, m)).toEqual({ x: 0, y: 0, width: 540, height: 800 });
});

test("empty margins are found from the pixels around the ink, against the corner colour", () => {
  const [w, h] = [100, 200];
  const px = new Uint8ClampedArray(w * h * 4).fill(250);
  // A block of ink from x 20..79, y 50..149.
  for (let y = 50; y < 150; y++) for (let x = 20; x < 80; x++) px.set([10, 10, 10, 255], (y * w + x) * 4);
  const m = emptyMargins(px, w, h, 0);
  expect(m.left).toBeCloseTo(0.2);
  expect(m.right).toBeCloseTo(0.2);
  expect(m.top).toBeCloseTo(0.25);
  expect(m.bottom).toBeCloseTo(0.25);
  expect(emptyMargins(new Uint8ClampedArray(w * h * 4).fill(255), w, h)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
});

test("cropping sets each page's visible area and leaves skipped pages alone", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  pdf.addPage([600, 800]).setRotation(degrees(90));
  const out = await PDFDocument.load(await cropPdf(await pdf.save(), (i) => (i === 0 ? { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 } : null)));
  const [a, b] = out.getPages();
  expect(a.getCropBox()).toEqual({ x: 60, y: 80, width: 480, height: 640 });
  expect(b.getCropBox()).toEqual({ x: 0, y: 0, width: 600, height: 800 });
});

import { sameMargins } from "../../src/tools/crop";

test("the same crop for every page keeps each side's smallest margin", () => {
  const a = { top: 0.1, right: 0.2, bottom: 0.05, left: 0.3 };
  const b = { top: 0.2, right: 0.1, bottom: 0.15, left: 0.25 };
  expect(sameMargins([a, b])).toEqual({ top: 0.1, right: 0.1, bottom: 0.05, left: 0.25 });
  expect(sameMargins([])).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
});
