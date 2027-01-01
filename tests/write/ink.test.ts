import { describe, expect, test } from "vitest";
import { INK_W, sheetFor, type Stroke } from "../../src/write/ink";

const line = (x: number, y: number): Stroke => ({ color: "#1b1f2a", width: 4, paths: [[[10, 10], [x, y]]] });
const portrait = 800 / 1184;
const landscape = 1264 / 680;

describe("sheetFor", () => {
  test("an empty sheet has the screen's shape", () => {
    const [w, h] = sheetFor(portrait, []);
    expect(w).toBe(INK_W);
    expect(w / h).toBeCloseTo(portrait, 2);
  });
  test("turning the tablet keeps every stroke on the sheet and the screen full", () => {
    const [w, h] = sheetFor(landscape, [line(700, 1100)]);
    expect(h).toBeGreaterThanOrEqual(1100);
    expect(w).toBeGreaterThanOrEqual(700);
    expect(w / h).toBeCloseTo(landscape, 2);
  });
  test("turning it again and again does not make the sheet grow", () => {
    const ink = [line(700, 1100)];
    const first = sheetFor(landscape, ink);
    sheetFor(portrait, ink);
    expect(sheetFor(landscape, ink)).toEqual(first);
    expect(sheetFor(portrait, ink)[0]).toBe(INK_W);
  });
  test("a box with no size yet gives a usable sheet", () => {
    for (const a of [0, NaN, Infinity]) expect(sheetFor(a, []).every((n) => n > 0 && Number.isFinite(n))).toBe(true);
  });
});
