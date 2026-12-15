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
