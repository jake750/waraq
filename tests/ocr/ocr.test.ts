import { ocrLanes, prepareForOcr } from "../../src/ocr/ocr";

test("a faded page on coloured paper becomes black ink on white", () => {
  // 100 pixels: 90 of cream paper (240, 230, 200), 10 of faded grey ink (150, 150, 150).
  const px = new Uint8ClampedArray(400);
  for (let i = 0; i < 100; i++) px.set(i < 10 ? [150, 150, 150, 255] : [240, 230, 200, 255], i * 4);
  prepareForOcr(px, 10, 10);
  expect([px[0], px[1], px[2]]).toEqual([0, 0, 0]);
  expect([px[400 - 4], px[400 - 3], px[400 - 2]]).toEqual([255, 255, 255]);
});

test("two engines on a computer, one on a phone or a small machine", () => {
  expect(ocrLanes(false, 8)).toBe(2);
  expect(ocrLanes(false, 2)).toBe(1);
  expect(ocrLanes(true, 8)).toBe(1);
});

import { unturnLine } from "../../src/ocr/ocr";
import { rotateGray } from "../../src/tools/scanClean";

test("a line read on the straightened page goes back where it is on the tilted one", () => {
  const line = { text: "x", x0: 60, y0: 20, x1: 80, y1: 30 };
  expect(unturnLine(line, 100, 100, 0)).toBe(line);
  // One ink pixel, turned as the page is straightened, then put back: it lands where it started.
  const w = 100;
  const g = new Uint8Array(w * w).fill(255);
  g[25 * w + 70] = 0;
  const straight = rotateGray(g, w, w, 5);
  const at = straight.indexOf(0);
  const [sx, sy] = [at % w, Math.floor(at / w)];
  const back = unturnLine({ text: "x", x0: sx - 1, y0: sy - 1, x1: sx + 1, y1: sy + 1 }, w, w, 5);
  expect(Math.abs((back.x0 + back.x1) / 2 - 70)).toBeLessThan(1.5);
  expect(Math.abs((back.y0 + back.y1) / 2 - 25)).toBeLessThan(1.5);
  expect(back.x1 - back.x0).toBe(2);
});
