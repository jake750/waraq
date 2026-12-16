import { describe, expect, it } from "vitest";
import { typeahead } from "../../src/reader/typeahead";

describe("typeahead", () => {
  const rows = ["Print", "Properties", "Share", "Bookmark"];
  it("jumps to the next row starting with the letter, and wraps", () => {
    expect(typeahead(rows, -1, "p")).toBe(0);
    expect(typeahead(rows, 0, "P")).toBe(1);
    expect(typeahead(rows, 1, "p")).toBe(0);
    expect(typeahead(rows, 0, "b")).toBe(3);
  });
  it("matches Arabic rows whatever the hamza", () => {
    expect(typeahead(["طباعة", "إضافة علامة"], 0, "ا")).toBe(1);
  });
  it("says when nothing matches", () => {
    expect(typeahead(rows, 0, "z")).toBe(-1);
  });
});
