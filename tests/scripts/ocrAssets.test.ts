import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script without types
import { OCR_FILES, shipsOn } from "../../scripts/ocr-assets-plugin.mjs";

describe("shipsOn", () => {
  it("leaves the engine without SIMD out of Android builds only", () => {
    expect(shipsOn("android", "core.js")).toBe(false);
    expect(shipsOn("android", "core-simd.js")).toBe(true);
    for (const p of ["windows", "darwin", undefined]) expect(shipsOn(p, "core.js")).toBe(true);
  });

  it("ships every other OCR file everywhere", () => {
    for (const name of Object.keys(OCR_FILES).filter((n) => n !== "core.js")) expect(shipsOn("android", name)).toBe(true);
  });
});
