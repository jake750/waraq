import { describe, expect, it } from "vitest";
import { NO_JUMPS, recordJump, scrollProgress, walkJumps } from "../../src/reader/jumps";

describe("jumps", () => {
  it("walks back and forward like a browser", () => {
    let j = recordJump(NO_JUMPS, 3); // 3 → 40
    j = recordJump(j, 40); // 40 → 7
    const b1 = walkJumps(j, 7, -1)!;
    expect(b1.to).toBe(40);
    const b2 = walkJumps(b1.jumps, 40, -1)!;
    expect(b2.to).toBe(3);
    expect(walkJumps(b2.jumps, 3, -1)).toBeNull();
    const f1 = walkJumps(b2.jumps, 3, 1)!;
    expect(f1.to).toBe(40);
    expect(walkJumps(f1.jumps, 40, 1)!.to).toBe(7);
  });
  it("drops the way forward after a new jump, and doesn't repeat a page", () => {
    let j = recordJump(NO_JUMPS, 3);
    j = walkJumps(j, 9, -1)!.jumps; // back at 3, 9 ahead
    j = recordJump(j, 3);
    expect(j.fwd).toEqual([]);
    expect(j.back).toEqual([3]);
  });
});

describe("scrollProgress", () => {
  it("is the share of the scrollable range", () => {
    expect(scrollProgress(0, 1000, 200)).toBe(0);
    expect(scrollProgress(400, 1000, 200)).toBe(0.5);
    expect(scrollProgress(900, 1000, 200)).toBe(1);
    expect(scrollProgress(0, 100, 200)).toBe(1);
  });
});

describe("jumps keep the place on the page", () => {
  it("goes back to the lines left, and skips a place the view is already on", () => {
    const j = recordJump(recordJump(NO_JUMPS, 2.4), 9.25);
    const r = walkJumps(j, 14, -1);
    expect(r?.to).toBe(9.25);
    // Already back on 9.25: the step goes on to 2.4 instead of standing still.
    expect(walkJumps(j, 9.25, -1)?.to).toBe(2.4);
    expect(walkJumps(recordJump(NO_JUMPS, 3), 3, -1)).toBeNull();
  });
});
