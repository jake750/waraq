import { lineRects, toUserRect } from "../../src/reader/selection";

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
