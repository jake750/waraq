
import { matchesPerPage, resultsText } from "../../src/text/search";

test("results count per page and copy as lines", () => {
  const results = [
    { page: 0, start: 0, end: 3 },
    { page: 2, start: 4, end: 7 },
    { page: 2, start: 8, end: 11 },
  ];
  expect([...matchesPerPage(results)]).toEqual([
    [0, 1],
    [2, 2],
  ]);
  const text = resultsText(results.slice(0, 2), (p) => (p === 0 ? "cat sat" : "the cat ran"), (n) => `Page ${n}`);
  expect(text.split("\n")).toEqual(["Page 1: [cat] sat", "Page 3: the [cat] ran"]);
});
