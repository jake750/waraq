// @vitest-environment happy-dom
import { bookmarkLabel, toggleBookmark } from "../../src/reader/bookmarks";
import { loadBookmarks, saveBookmarks } from "../../src/prefs";

test("marking a page adds it in page order; marking it again takes it off", () => {
  let l = toggleBookmark([], 7, "seven");
  l = toggleBookmark(l, 2, "two");
  expect(l.map((b) => b.page)).toEqual([2, 7]);
  expect(toggleBookmark(l, 7, "")).toEqual([{ page: 2, label: "two" }]);
});

test("a label is the start of the page's text on one line", () => {
  expect(bookmarkLabel("  الفصل\n الأول   ")).toBe("الفصل الأول");
  expect(bookmarkLabel("a".repeat(100), 10)).toBe(`${"a".repeat(9)}…`);
});

test("bookmarks are kept per document, and an emptied list is forgotten", () => {
  saveBookmarks("a.pdf", [{ page: 3, label: "x" }]);
  saveBookmarks("b.pdf", [{ page: 1, label: "y" }]);
  expect(loadBookmarks("a.pdf")).toEqual([{ page: 3, label: "x" }]);
  saveBookmarks("a.pdf", []);
  expect(loadBookmarks("a.pdf")).toEqual([]);
  expect(loadBookmarks("b.pdf")).toEqual([{ page: 1, label: "y" }]);
});
