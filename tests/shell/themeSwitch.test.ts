import { describe, expect, it } from "vitest";
import { originOf, revealRadius } from "../../src/shell/themeSwitch";

const view = { w: 400, h: 800 };

describe("theme switch origin", () => {
  it("uses the given point first", () => {
    expect(originOf({ x: 5, y: 6 }, { x: 1, y: 2, at: 0 }, 10, view)).toEqual({ x: 5, y: 6 });
  });
  it("uses a recent press", () => {
    expect(originOf(undefined, { x: 30, y: 40, at: 1000 }, 1500, view)).toEqual({ x: 30, y: 40 });
  });
  it("falls back to the centre when the press is old or missing", () => {
    expect(originOf(undefined, { x: 30, y: 40, at: 0 }, 5000, view)).toEqual({ x: 200, y: 400 });
    expect(originOf(undefined, null, 0, view)).toEqual({ x: 200, y: 400 });
  });
});

describe("reveal radius", () => {
  it("reaches the farthest corner", () => {
    expect(revealRadius({ x: 0, y: 0 }, view)).toBe(Math.ceil(Math.hypot(400, 800)));
    expect(revealRadius({ x: 200, y: 400 }, view)).toBe(Math.ceil(Math.hypot(200, 400)));
  });
});
