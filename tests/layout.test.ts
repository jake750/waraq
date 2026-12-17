import { fitScale, rowScales, pageOffsets, spreadGroups, visiblePages, rowAt, detailRegion, regionCovers } from "../src/reader/layout";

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

  it("a pinch that ends near or below the page width settles back on it", async () => {
    const { pinchSettles } = await import("../src/reader/layout");
    expect(pinchSettles(0.8, 0.85)).toBe("width"); // a little under the width: back to it
    expect(pinchSettles(0.62, 0.85, 0.6)).toBe("page"); // near the whole page
    expect(pinchSettles(0.45, 0.85, 0.8)).toBe(0.45); // clearly smaller: kept, several pages in view
    expect(pinchSettles(0.88, 0.85)).toBe("width"); // in and almost all the way out again
    expect(pinchSettles(1.2, 0.85)).toBe(1.2); // still zoomed in: kept
  });
});

describe("detailRegion", () => {
  it("grows the shown part by the margin and clamps it to the page", () => {
    // A 2000×3000 page; the view shows 400×600 of it starting at (800, 1000).
    expect(detailRegion(2000, 3000, { x: 800, y: 1000, w: 400, h: 600 }, 0.25)).toEqual({ x: 700, y: 850, w: 600, h: 900 });
    // Near the top-left corner the margin stops at the page edge.
    expect(detailRegion(2000, 3000, { x: -50, y: -100, w: 400, h: 600 }, 0.25)).toEqual({ x: 0, y: 0, w: 450, h: 650 });
  });
  it("is null when the page is out of view", () => {
    expect(detailRegion(2000, 3000, { x: 0, y: 3200, w: 400, h: 600 }, 0.25)).toBeNull();
  });
  it("covers a view that moved only a little", () => {
    const r = detailRegion(2000, 3000, { x: 800, y: 1000, w: 400, h: 600 }, 0.25)!;
    expect(regionCovers(r, { x: 850, y: 1100, w: 400, h: 600 }, 2000, 3000)).toBe(true);
    expect(regionCovers(r, { x: 800, y: 1400, w: 400, h: 600 }, 2000, 3000)).toBe(false);
    // Past the page's end only the part on the page counts.
    const end = detailRegion(2000, 3000, { x: 800, y: 2600, w: 400, h: 600 }, 0.25)!;
    expect(regionCovers(end, { x: 800, y: 2700, w: 400, h: 600 }, 2000, 3000)).toBe(true);
  });
});

test("atScrollEdge: the end of the scroll in either direction", async () => {
  const { atScrollEdge } = await import("../src/reader/layout");
  expect(atScrollEdge(0, 2000, 800, -1)).toBe(true);
  expect(atScrollEdge(0, 2000, 800, 1)).toBe(false);
  expect(atScrollEdge(1199, 2000, 800, 1)).toBe(true);
  expect(atScrollEdge(600, 2000, 800, -1)).toBe(false);
  // A page that fits the view is at both ends.
  expect(atScrollEdge(0, 700, 800, 1)).toBe(true);
});

test("placeInPage: the view's top as a share of its page", async () => {
  const { placeInPage } = await import("../src/reader/layout");
  expect(placeInPage(1500, 1000, 1000)).toBe(0.5);
  expect(placeInPage(900, 1000, 1000)).toBe(0);
  expect(placeInPage(2600, 1000, 1000)).toBe(1);
  expect(placeInPage(1333.33, 1000, 1000)).toBe(0.333);
  expect(placeInPage(10, 0, 0)).toBe(0);
});

test("rowIndexAt finds the row under a position by binary search", async () => {
  const { rowIndexAt } = await import("../src/reader/layout");
  const tops = pageOffsets(Array.from({ length: 5000 }, () => 100), 10);
  expect(rowIndexAt(-50, tops)).toBe(0);
  expect(rowIndexAt(0, tops)).toBe(0);
  expect(rowIndexAt(109, tops)).toBe(0);
  expect(rowIndexAt(110, tops)).toBe(1);
  expect(rowIndexAt(110 * 4321 + 5, tops)).toBe(4321);
  expect(rowIndexAt(1e9, tops)).toBe(4999);
  expect(rowIndexAt(5, [])).toBe(0);
  // rowAt agrees with a plain walk.
  for (const y of [0, 55, 110, 3333, 549_999]) {
    let r = 0;
    while (r + 1 < tops.length && tops[r + 1] <= y) r++;
    expect(rowAt(y, tops, tops.map(() => 100)).row).toBe(r);
  }
});

test("rowIndex maps every page to its row", async () => {
  const { rowIndex } = await import("../src/reader/layout");
  const m = rowIndex(spreadGroups(5, true));
  expect([1, 2, 3, 4, 5].map((p) => m.get(p))).toEqual([0, 1, 1, 2, 2]);
  expect(m.get(6)).toBeUndefined();
});

test("canPan: room to move a wide page left or right, in either box direction", async () => {
  const { canPan } = await import("../src/reader/layout");
  // LTR box: 0 is the left edge.
  expect(canPan(0, 300, false, -1)).toBe(false);
  expect(canPan(0, 300, false, 1)).toBe(true);
  expect(canPan(300, 300, false, 1)).toBe(false);
  // RTL box: 0 is the right edge, −300 the left one.
  expect(canPan(0, 300, true, 1)).toBe(false);
  expect(canPan(0, 300, true, -1)).toBe(true);
  expect(canPan(-300, 300, true, -1)).toBe(false);
  // Nothing to pan when the page fits.
  expect(canPan(0, 0, false, 1)).toBe(false);
});
