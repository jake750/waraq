import { describe, expect, it } from "vitest";
import { pageFromLabel, pageLabel } from "../../src/reader/pageLabels";

const labels = ["i", "ii", "iii", "1", "2", "4"];

describe("pageLabel", () => {
  it("gives the printed name only where it differs from the number", () => {
    expect(pageLabel(labels, 2)).toBe("ii");
    expect(pageLabel(["1", "2"], 2)).toBeNull();
    expect(pageLabel(labels, 6)).toBe("4");
    expect(pageLabel(null, 1)).toBeNull();
    expect(pageLabel(labels, 99)).toBeNull();
  });
});

describe("pageFromLabel", () => {
  it("finds a page by its printed name, ignoring case", () => {
    expect(pageFromLabel(labels, "III")).toBe(3);
    expect(pageFromLabel(labels, "x")).toBeNull();
    expect(pageFromLabel(null, "i")).toBeNull();
  });
});
