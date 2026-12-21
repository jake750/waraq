// @vitest-environment happy-dom
import { beforeEach, expect, test } from "vitest";
import { sectionUsed, usedSections } from "../../src/shell/sections";

beforeEach(() => localStorage.clear());

test("remembers the sections used, the last one first", () => {
  expect(usedSections()).toEqual([]);
  for (const s of ["notes", "docs", "notes", "notes"]) sectionUsed(s);
  expect(usedSections()).toEqual(["notes", "docs"]);
});

test("a damaged list counts as none", () => {
  localStorage.setItem("waraq.sections", "{oops");
  expect(usedSections()).toEqual([]);
  localStorage.setItem("waraq.sections", '[1,"docs"]');
  expect(usedSections()).toEqual(["docs"]);
});
