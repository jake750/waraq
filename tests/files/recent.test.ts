
import { readProgress, recentGroup, sortRecent } from "../../src/files/recent";

test("recent files sort by name with starred first, and group by date", () => {
  const ref = { kind: "path" as const, path: "x" };
  const now = new Date(2026, 11, 16, 15, 0).getTime();
  const item = (name: string, daysAgo: number, starred = false) => ({ key: name, name, ref, openedAt: now - daysAgo * 86_400_000, lastPage: 1, ...(starred ? { starred } : {}) });
  const items = [item("b10", 0), item("B2", 3), item("a", 10, true)];
  expect(sortRecent(items, "name").map((i) => i.name)).toEqual(["a", "B2", "b10"]);
  expect(sortRecent(items, "recent").map((i) => i.name)).toEqual(["a", "b10", "B2"]);
  expect(items.map((i) => recentGroup(i, now))).toEqual(["today", "week", "starred"]);
  expect(recentGroup(item("old", 8), now)).toBe("older");
});

test("reading progress needs the page count", () => {
  const ref = { kind: "path" as const, path: "x" };
  const base = { key: "k", name: "n", ref, openedAt: 0 };
  expect(readProgress({ ...base, lastPage: 5 })).toBeNull();
  expect(readProgress({ ...base, lastPage: 1, pages: 9 })).toBe(0);
  expect(readProgress({ ...base, lastPage: 9, pages: 9 })).toBe(1);
  expect(readProgress({ ...base, lastPage: 5, pages: 9 })).toBe(0.5);
});
