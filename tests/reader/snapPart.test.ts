import { boxOf, partOf, snapScale } from "../../src/reader/snapPart";

test("the dragged box becomes a part of the page, clipped to it", () => {
  expect(boxOf([50, 80], [10, 20])).toEqual({ x: 10, y: 20, w: 40, h: 60 });
  const page = { x: 100, y: 100, w: 200, h: 400 };
  expect(partOf({ x: 150, y: 200, w: 100, h: 100 }, page)).toEqual({ fx: 0.25, fy: 0.25, fw: 0.5, fh: 0.25 });
  // Running past the page's edge: only the page's part.
  expect(partOf({ x: 50, y: 450, w: 100, h: 200 }, page)).toEqual({ fx: 0, fy: 0.875, fw: 0.25, fh: 0.125 });
  expect(partOf({ x: 0, y: 0, w: 50, h: 50 }, page)).toBeNull();
  expect(partOf({ x: 150, y: 200, w: 4, h: 100 }, page)).toBeNull();
});

test("small parts are drawn larger, within the canvas limits", () => {
  expect(snapScale(595, 842, { fx: 0, fy: 0, fw: 1, fh: 1 })).toBeCloseTo(2000 / 595);
  expect(snapScale(595, 842, { fx: 0, fy: 0, fw: 0.1, fh: 0.1 })).toBe(4);
  expect(snapScale(5000, 5000, { fx: 0, fy: 0, fw: 0.1, fh: 0.1 })).toBeCloseTo(Math.sqrt(40e6 / 25e6));
});

test("only the part's own pixels are drawn, placed where it sits on the page", async () => {
  const { partPixels } = await import("../../src/reader/snapPart");
  expect(partPixels(1000, 2000, { fx: 0.25, fy: 0.5, fw: 0.5, fh: 0.25 })).toEqual({ x: 250, y: 1000, w: 500, h: 500 });
  // A sliver still gets a pixel; the page's partial last pixel counts, as the whole-page canvas had it.
  expect(partPixels(999.5, 10, { fx: 0, fy: 0, fw: 0.0001, fh: 1 })).toEqual({ x: 0, y: 0, w: 1, h: 10 });
});
