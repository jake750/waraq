import { fitScale, rowScales, pageOffsets, spreadGroups, visiblePages, rowAt } from "../src/reader/layout";

test("offsets", () => expect(pageOffsets([100, 100, 100], 10)).toEqual([0, 110, 220]));

test("visible", () => {
  const h = [100, 100, 100, 100, 100];
  expect(visiblePages(150, 100, h, 10, 0)).toEqual([1, 2]);
  expect(visiblePages(150, 100, h, 10, 1)).toEqual([0, 1, 2, 3]);
  expect(visiblePages(0, 50, h, 10, 2)).toEqual([0, 1, 2]);
});

test("500 pages keeps the window small", () =>
  expect(visiblePages(400_000, 900, Array(500).fill(1100), 12, 2).length).toBeLessThanOrEqual(6));

test("spreads", () => {
  expect(spreadGroups(5, true)).toEqual([[1], [2, 3], [4, 5]]);
  expect(spreadGroups(4, false)).toEqual([[1, 2], [3, 4]]);
  expect(spreadGroups(1, true)).toEqual([[1]]);
});

test("fit", () => {
  expect(fitScale("width", { w: 600, h: 800 }, { w: 1200, h: 800 })).toBe(2);
  expect(fitScale("page", { w: 600, h: 800 }, { w: 1200, h: 800 })).toBe(1);
});

describe("rowScales", () => {
  const sizes = [{ w: 600, h: 800 }, { w: 1000, h: 700 }, { w: 600, h: 800 }];
  it("fits each page's own width, so a wide page fills the width too", () => {
    expect(rowScales([[1], [2], [3]], sizes, "width", 1, { w: 1200, h: 900 }, 10)).toEqual([2, 1.2, 2]);
  });
  it("uses the manual zoom for every row when not fitting", () => {
    expect(rowScales([[1], [2]], sizes, null, 1.5, { w: 1200, h: 900 }, 10)).toEqual([1.5, 1.5]);
  });
  it("keeps a lone cover in spread view at half the width", () => {
    const [cover, pair] = rowScales([[1], [2, 3]], [sizes[0], sizes[0], sizes[0]], "width", 1, { w: 1210, h: 900 }, 10, 2);
    expect(cover).toBe(1);
    expect(pair).toBe(1);
  });
});

test("rowAt finds the row and the fraction down it", () => {
  const tops = [0, 110, 220];
  const heights = [100, 100, 100];
  expect(rowAt(0, tops, heights)).toEqual({ row: 0, frac: 0 });
  expect(rowAt(150, tops, heights)).toEqual({ row: 1, frac: 0.4 });
  expect(rowAt(105, tops, heights)).toEqual({ row: 0, frac: 1.05 });
  expect(rowAt(500, tops, heights).row).toBe(2);
  expect(rowAt(-20, tops, heights)).toEqual({ row: 0, frac: -0.2 });
});

describe("double tap", () => {
  it("counts two taps close in time and place as one double tap", async () => {
    const { isDoubleTap, DOUBLE_TAP_MS, DOUBLE_TAP_PX } = await import("../src/reader/layout");
    const a = { x: 100, y: 200, t: 1000 };
    expect(isDoubleTap(null, a)).toBe(false);
    expect(isDoubleTap(a, { x: 110, y: 205, t: 1000 + DOUBLE_TAP_MS - 50 })).toBe(true);
    expect(isDoubleTap(a, { x: 100, y: 200, t: 1000 + DOUBLE_TAP_MS + 1 })).toBe(false);
    expect(isDoubleTap(a, { x: 100 + DOUBLE_TAP_PX + 1, y: 200, t: 1100 })).toBe(false);
  });

  it("zooms in 2.5x from the page width, and back to it when zoomed in", async () => {
    const { doubleTapScale } = await import("../src/reader/layout");
    expect(doubleTapScale(0.6, 0.6, 5)).toBeCloseTo(1.5);
    expect(doubleTapScale(1.5, 0.6, 5)).toBe(0.6);
    // From "whole page" (smaller than the width) it zooms in past the width.
    expect(doubleTapScale(0.4, 0.6, 5)).toBeCloseTo(1.5);
    expect(doubleTapScale(3, 3, 5)).toBe(5);
  });
});
