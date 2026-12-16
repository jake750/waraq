import { describe, expect, it } from "vitest";
import { pdfDate } from "../../src/text/pdfDate";

describe("pdfDate", () => {
  it("reads a full PDF date", () => {
    expect(pdfDate("D:20261215093000+03'00'")).toBe(Date.UTC(2026, 11, 15, 9, 30, 0));
  });
  it("fills missing parts with their start", () => {
    expect(pdfDate("D:2026")).toBe(Date.UTC(2026, 0, 1));
    expect(pdfDate("20260301")).toBe(Date.UTC(2026, 2, 1));
  });
  it("says when it isn't a date", () => {
    expect(pdfDate("yesterday")).toBeUndefined();
    expect(pdfDate("")).toBeUndefined();
  });
});
