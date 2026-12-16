import { describe, expect, it } from "vitest";
import { STAMP_COLORS, STAMPS, stampSize } from "../../src/editor/stamps";

describe("stamps", () => {
  it("has a colour for every stamp", () => {
    for (const s of STAMPS) expect(STAMP_COLORS[s]).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it("sizes the frame around the wider line, with padding", () => {
    expect(stampSize(100, 60, 24, 12, 10)).toEqual({ w: 120, h: Math.ceil(24 * 1.25 + 12 * 1.5 + 16) });
    expect(stampSize(40, 90, 24, 12, 10).w).toBe(110);
  });
});
