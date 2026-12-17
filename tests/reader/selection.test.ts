import { clipItem, lineRects, toUserRect } from "../../src/reader/selection";

test("pieces of one line become one rect, lines stay apart, top line first", () => {
  const lines = lineRects([
    { x: 100, y: 500, w: 40, h: 12 },
    { x: 60, y: 501, w: 38, h: 11 },
    { x: 138, y: 499, w: 20, h: 13 },
    { x: 60, y: 480, w: 90, h: 12 },
    { x: 0, y: 0, w: 0, h: 12 },
  ]);
  expect(lines).toEqual([
    { x: 60, y: 499, w: 98, h: 13 },
    { x: 60, y: 480, w: 90, h: 12 },
  ]);
});

test("a screen rect goes through the page's viewport to user space, y up", () => {
  // A page 800pt tall shown at 2× without a turn: y flips.
  const toPdf = (x: number, y: number) => [x / 2, 800 - y / 2];
  expect(toUserRect({ left: 100, top: 200, width: 60, height: 20 }, toPdf)).toEqual({ x: 50, y: 690, w: 30, h: 10 });
});

test("clipItem keeps the selected letters and their place on the line", () => {
  const ltr = { str: "hello world", dir: "ltr", width: 110, transform: [10, 0, 0, 10, 100, 700] };
  const w = clipItem(ltr, 6, 11);
  expect(w.str).toBe("world");
  expect(w.width).toBeCloseTo(50);
  expect(w.transform[4]).toBeCloseTo(160);
  // RTL: the first letters in reading order are drawn at the right end.
  const rtl = { str: "كتاب جميل", dir: "rtl", width: 90, transform: [10, 0, 0, 10, 0, 700] };
  const first = clipItem(rtl, 0, 4);
  expect(first.str).toBe("كتاب");
  expect(first.transform[4]).toBeCloseTo(50);
  expect(first.width).toBeCloseTo(40);
  // The whole item, or nothing to cut: the same item back.
  expect(clipItem(rtl, 0, 9)).toBe(rtl);
});
