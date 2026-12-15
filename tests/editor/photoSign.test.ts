import { inkBounds, inkFromPhoto } from "../../src/editor/photoSign";

/** A grey-ish paper photo (uneven light) with a dark stroke across the middle. */
function photo(w: number, h: number) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const stroke = y >= 9 && y <= 11 && x >= 5 && x < 35;
      const v = stroke ? 40 : 200 + (x % 7); // paper isn't pure white in a photo
      px[o] = px[o + 1] = px[o + 2] = v;
      px[o + 3] = 255;
    }
  return px;
}

test("paper becomes see-through and the strokes take the ink colour", () => {
  const out = inkFromPhoto(photo(40, 20), 40, 20, [20, 32, 74])!;
  const at = (x: number, y: number) => [...out.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4)];
  expect(at(10, 10)).toEqual([20, 32, 74, 255]);
  expect(at(10, 2)[3]).toBe(0);
  expect(inkBounds(out, 40, 20, 0)).toEqual({ x: 5, y: 9, w: 30, h: 3 });
});

test("a photo without writing gives nothing", () => {
  const blank = new Uint8ClampedArray(20 * 20 * 4).fill(210);
  expect(inkFromPhoto(blank, 20, 20, [0, 0, 0])).toBeNull();
});
