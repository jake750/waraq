import { RecentStore, starredFirst } from "../src/files/recent";
import { docKey } from "../src/files/docRef";
import { memKV } from "./helpers";

test("most recent first, deduped, capped", async () => {
  let t = 0;
  const s = new RecentStore(memKV(), () => ++t, 3);
  for (const p of ["a", "b", "c", "a", "d"]) await s.touch({ kind: "path", path: p }, p);
  expect((await s.list()).map((i) => i.key)).toEqual(["d", "a", "c"]);
});

test("last page survives touch", async () => {
  const s = new RecentStore(memKV());
  const r = { kind: "path", path: "x" } as const;
  await s.touch(r, "x");
  await s.setLastPage("x", 7);
  await s.touch(r, "x");
  expect((await s.list())[0].lastPage).toBe(7);
});

test("remove", async () => {
  const s = new RecentStore(memKV());
  await s.touch({ kind: "path", path: "x" }, "x");
  await s.remove("x");
  expect(await s.list()).toEqual([]);
});

test("uri refs are keyed by uri", async () => {
  const s = new RecentStore(memKV());
  const item = await s.touch({ kind: "uri", uri: "content://docs/1" }, "a.pdf");
  expect(item).toMatchObject({ key: "content://docs/1", name: "a.pdf", lastPage: 1 });
});

test("setLastPage on unknown key is ignored", async () => {
  const s = new RecentStore(memKV());
  await s.setLastPage("nope", 3);
  expect(await s.list()).toEqual([]);
});

test("the same Android file under a new uri replaces its old entry and keeps the page", async () => {
  const s = new RecentStore(memKV());
  await s.touch({ kind: "uri", uri: "content://a/1" }, "report.pdf");
  await s.setLastPage("content://a/1", 4);
  await s.touch({ kind: "path", path: "report.pdf" }, "report.pdf");
  const item = await s.touch({ kind: "uri", uri: "content://b/9" }, "report.pdf");
  expect(item.lastPage).toBe(4);
  expect((await s.list()).map((i) => i.key)).toEqual(["content://b/9", "report.pdf"]);
});

test("restore puts a removed item back in order", async () => {
  let t = 0;
  const s = new RecentStore(memKV(), () => ++t);
  for (const p of ["a", "b", "c"]) await s.touch({ kind: "path", path: p }, p);
  const b = (await s.list()).find((i) => i.key === "b")!;
  await s.remove("b");
  await s.restore(b);
  expect((await s.list()).map((i) => i.key)).toEqual(["c", "b", "a"]);
});

test("a thumbnail survives reopening and can be cleared", async () => {
  const s = new RecentStore(memKV());
  const r = { kind: "path", path: "x" } as const;
  await s.touch(r, "x");
  await s.setThumb("x", "data:image/jpeg;base64,AA");
  await s.touch(r, "x");
  expect((await s.list())[0].thumb).toBe("data:image/jpeg;base64,AA");
  await s.setThumb("x", undefined);
  expect((await s.list())[0].thumb).toBeUndefined();
});

test("a password-protected file is marked locked and keeps no picture", async () => {
  const s = new RecentStore(memKV());
  const r = { kind: "path", path: "x" } as const;
  await s.touch(r, "x");
  await s.setThumb("x", "data:image/jpeg;base64,AA");
  await s.setLocked("x");
  await s.touch(r, "x");
  const [item] = await s.list();
  expect(item.locked).toBe(true);
  expect(item.thumb).toBeUndefined();
});

test("changes made at the same time don't overwrite each other", async () => {
  const s = new RecentStore(memKV());
  await s.touch({ kind: "path", path: "x" }, "x");
  // The page-1 picture and the reader's page arrive together, without waiting for each other.
  await Promise.all([s.setThumb("x", "data:thumb"), s.setLastPage("x", 9), s.touch({ kind: "path", path: "y" }, "y")]);
  const items = await s.list();
  expect(items.map((i) => i.key)).toEqual(["y", "x"]);
  expect(items[1]).toMatchObject({ thumb: "data:thumb", lastPage: 9 });
});

test("a failed change doesn't block the ones after it", async () => {
  const kv = memKV();
  const s = new RecentStore({ get: kv.get, set: () => Promise.reject(new Error("disk full")) });
  await expect(s.touch({ kind: "path", path: "x" }, "x")).rejects.toThrow("disk full");
  await expect(s.list()).resolves.toEqual([]);
});

test("starred files come first and never drop off the end", async () => {
  let t = 0;
  const s = new RecentStore(memKV(), () => ++t, 3);
  const ref = (n: string) => ({ kind: "path" as const, path: `/d/${n}.pdf` });
  await s.touch(ref("a"), "a.pdf");
  await s.touch(ref("b"), "b.pdf");
  await s.setStarred(docKey(ref("a")), true);
  for (const n of ["c", "d", "e", "f"]) await s.touch(ref(n), `${n}.pdf`);
  const list = await s.list();
  expect(list.map((i) => i.name)).toEqual(["f.pdf", "e.pdf", "a.pdf"]);
  expect(starredFirst(list).map((i) => i.name)).toEqual(["a.pdf", "f.pdf", "e.pdf"]);
  // Opening it again keeps the star.
  await s.touch(ref("a"), "a.pdf");
  expect((await s.list())[0]).toMatchObject({ name: "a.pdf", starred: true });
  await s.setStarred(docKey(ref("a")), false);
  expect((await s.list()).some((i) => i.starred)).toBe(false);
});

test("clear empties the list, and restoreAll brings it back with anything opened since", async () => {
  let t = 0;
  const s = new RecentStore(memKV(), () => ++t);
  for (const p of ["a", "b"]) await s.touch({ kind: "path", path: p }, p);
  const old = await s.clear();
  expect(await s.list()).toEqual([]);
  await s.touch({ kind: "path", path: "c" }, "c");
  await s.restoreAll(old);
  expect((await s.list()).map((i) => i.key)).toEqual(["c", "b", "a"]);
});
