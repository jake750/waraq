import { expect, test } from "vitest";
import { enhance, findPaper, flatSize, flatten, homography, isConvex, turn, type P, type Quad } from "../../src/scan/paper";
import type { Pixels } from "../../src/tools/scanClean";

/** A white sheet with dark lines, seen at an angle on a dark table. */
const QUAD: Quad = [[120, 70], [520, 110], [470, 430], [90, 380]];
function photo(shade = (_x: number, _y: number) => 1): Pixels {
  const [w, h] = [640, 480];
  const rgba = new Uint8ClampedArray(w * h * 4);
  const inside = (x: number, y: number) => QUAD.every((a, i) => {
    const b = QUAD[(i + 1) % 4];
    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0;
  });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ink = y % 40 < 5 && x > 180 && x < 420;
      const v = (inside(x, y) ? (ink ? 40 : 235) : 60) * shade(x, y);
      rgba.set([v, v, v, 255], (y * w + x) * 4);
    }
  return { rgba, w, h };
}
const at = (p: Pixels, x: number, y: number) => p.rgba[(y * p.w + x) * 4];

test("the sheet's four corners are found", () => {
  const q = findPaper(photo())!;
  q.forEach(([x, y], i) => {
    expect(Math.hypot(x - QUAD[i][0], y - QUAD[i][1])).toBeLessThan(8);
  });
});
test("a photo with no sheet in it gives none", () => {
  const flat = { rgba: new Uint8ClampedArray(200 * 200 * 4).fill(128), w: 200, h: 200 };
  expect(findPaper(flat)).toBeNull();
});
test("the map takes the rectangle's corners onto the sheet's", () => {
  const m = homography(QUAD, 100, 80);
  const go = (x: number, y: number): P => {
    const d = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d];
  };
  [[0, 0], [100, 0], [100, 80], [0, 80]].forEach(([x, y], i) => {
    expect(go(x, y)[0]).toBeCloseTo(QUAD[i][0], 6);
    expect(go(x, y)[1]).toBeCloseTo(QUAD[i][1], 6);
  });
});
test("the flat page is all sheet, and no table is left at its edges", () => {
  const [w, h] = flatSize(QUAD, 400);
  expect(Math.max(w, h)).toBe(400);
  const page = flatten(photo(), QUAD, w, h);
  for (const [x, y] of [[3, 3], [w - 4, 3], [w - 4, h - 4], [3, h - 4]]) expect(at(page, x, y)).toBeGreaterThan(200);
});
test("a shadow across the paper goes, and the ink stays", () => {
  const shaded = flatten(photo((x) => 1 - x / 1100), QUAD, 400, 320);
  for (const f of ["clean", "bw"] as const) {
    const out = enhance(shaded, f);
    expect(at(out, 6, 300)).toBeGreaterThan(240);
    expect(at(out, 393, 10)).toBeGreaterThan(240);
    let dark = 0;
    for (let i = 0; i < out.rgba.length; i += 4) if (out.rgba[i] < 120) dark++;
    expect(dark).toBeGreaterThan(2000);
  }
});
test("a quarter turn moves the top left corner to the top right", () => {
  const p = { rgba: new Uint8ClampedArray([1, 0, 0, 255, 2, 0, 0, 255]), w: 2, h: 1 };
  const t = turn(p);
  expect([t.w, t.h, t.rgba[0], t.rgba[4]]).toEqual([1, 2, 1, 2]);
});
test("crossed corners are refused", () => {
  expect(isConvex(QUAD)).toBe(true);
  expect(isConvex([QUAD[0], QUAD[2], QUAD[1], QUAD[3]])).toBe(false);
});
