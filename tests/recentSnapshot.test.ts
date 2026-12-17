// @vitest-environment happy-dom
import { beforeEach, expect, test } from "vitest";
import { loadRecentSnapshot, saveRecentSnapshot } from "../src/prefs";

beforeEach(() => localStorage.clear());

test("the Recent list comes back as it was saved, for Home's first paint", () => {
  const items = [
    { key: "C:\\a.pdf", name: "a.pdf", ref: { kind: "path" as const, path: "C:\\a.pdf" }, openedAt: 5, lastPage: 3, thumb: "data:image/jpeg;base64,xx" },
    { key: "content://x", name: "b.pdf", ref: { kind: "uri" as const, uri: "content://x" }, openedAt: 4, lastPage: 1 },
  ];
  saveRecentSnapshot(items);
  expect(loadRecentSnapshot()).toEqual(items);
});

test("nothing saved, or a damaged copy, gives an empty list; bad entries are left out", () => {
  expect(loadRecentSnapshot()).toEqual([]);
  localStorage.setItem("waraq.recentSnapshot", "{not json");
  expect(loadRecentSnapshot()).toEqual([]);
  localStorage.setItem("waraq.recentSnapshot", JSON.stringify({ key: "a" }));
  expect(loadRecentSnapshot()).toEqual([]);
  const ok = { key: "a", name: "a.pdf", ref: { kind: "path", path: "a" }, openedAt: 1, lastPage: 1 };
  localStorage.setItem("waraq.recentSnapshot", JSON.stringify([ok, null, { ...ok, ref: { kind: "ftp" } }, { ...ok, lastPage: "2" }]));
  expect(loadRecentSnapshot()).toEqual([ok]);
});
