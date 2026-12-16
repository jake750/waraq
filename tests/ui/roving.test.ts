import { describe, expect, it } from "vitest";
import { rovingIndex } from "../../src/ui/roving";

describe("rovingIndex", () => {
  it("moves with the reading direction and wraps", () => {
    expect(rovingIndex("ArrowRight", 0, 3, false)).toBe(1);
    expect(rovingIndex("ArrowRight", 0, 3, true)).toBe(2);
    expect(rovingIndex("ArrowLeft", 0, 3, true)).toBe(1);
    expect(rovingIndex("ArrowDown", 2, 3, false)).toBe(0);
    expect(rovingIndex("ArrowUp", 0, 3, true)).toBe(2);
  });
  it("goes to the ends and ignores other keys", () => {
    expect(rovingIndex("Home", 2, 5, false)).toBe(0);
    expect(rovingIndex("End", 0, 5, true)).toBe(4);
    expect(rovingIndex("a", 0, 5, false)).toBeNull();
    expect(rovingIndex("ArrowRight", 0, 0, false)).toBeNull();
  });
});

import { nearestInDirection } from "../../src/ui/roving";

describe("nearestInDirection", () => {
  // Two columns: 0 1 / 2 3 / 4 (alone in the last row).
  const box = (col: number, row: number) => ({ left: col * 100, right: col * 100 + 90, top: row * 50, bottom: row * 50 + 40 });
  const grid = [box(0, 0), box(1, 0), box(0, 1), box(1, 1), box(0, 2)];
  it("moves down and up a column", () => {
    expect(nearestInDirection(grid, 1, "down")).toBe(3);
    expect(nearestInDirection(grid, 3, "down")).toBe(4);
    expect(nearestInDirection(grid, 4, "up")).toBe(2);
    expect(nearestInDirection(grid, 4, "down")).toBeNull();
  });
  it("moves sideways within a row only", () => {
    expect(nearestInDirection(grid, 2, "right")).toBe(3);
    expect(nearestInDirection(grid, 3, "left")).toBe(2);
    expect(nearestInDirection(grid, 4, "right")).toBeNull();
  });
});
