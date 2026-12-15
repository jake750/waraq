import { caretPts, cloudCurves, squiggle } from "../../src/editor/shapes";

test("a wavy underline spans its line and swings above and below one height", () => {
  const pts = squiggle({ x: 10, y: 100, w: 60, h: 12 });
  expect(pts[0][0]).toBe(10);
  expect(pts.at(-1)![0]).toBeCloseTo(70);
  const ys = new Set(pts.map((p) => p[1].toFixed(2)));
  expect(ys.size).toBe(2);
  expect(Math.max(...pts.map((p) => p[1]))).toBeLessThan(100 + 12 * 0.5);
});

test("a cloud goes round the whole box and bulges outwards", () => {
  const { start, curves } = cloudCurves(0, 0, 100, 50, 20);
  expect(start).toEqual([0, 0]);
  expect(curves.at(-1)![2]).toEqual([0, 0]);
  // The bottom side's scallops bulge downwards (outside a y-up box).
  expect(curves[0][0][1]).toBeLessThan(0);
  // The right side's bulge to the right.
  const right = curves.find((c) => c[2][0] === 100 && c[2][1] > 0 && c[2][1] < 50)!;
  expect(right[0][0]).toBeGreaterThan(100);
  expect(curves.length).toBe(5 + 3 + 5 + 3);
});

test("a caret's tip is where the text goes in", () => {
  expect(caretPts([50, 50])[1]).toEqual([50, 50]);
});
