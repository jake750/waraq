import { cachedText, searchFiles, type FileHit } from "../../src/files/searchAll";
import type { RecentItem } from "../../src/files/recent";

const item = (name: string, extra: Partial<RecentItem> = {}): RecentItem => ({ key: name, name, ref: { kind: "path", path: name }, openedAt: 1, lastPage: 1, ...extra });

test("finds the files that contain the words, with their first page and a snippet", async () => {
  const texts: Record<string, string[] | null> = {
    "a.pdf": ["nothing here", "the Harbour opens at dawn"],
    "b.pdf": ["قرأتُ الكتابَ", "ثم عاد الكتاب إلى المكتبة"],
    "c.pdf": null,
  };
  const hits: FileHit[] = [];
  const r = await searchFiles([item("a.pdf"), item("b.pdf"), item("c.pdf"), item("d.pdf", { locked: true })], "harbour", async (i) => texts[i.name] ?? null, (h) => hits.push(h));
  expect(r).toEqual({ searched: 2, failed: 2 });
  expect(hits.map((h) => [h.item.name, h.page, h.snippet[1], h.count])).toEqual([["a.pdf", 2, "Harbour", 1]]);
  // Arabic without its marks finds the marked text.
  const ar: FileHit[] = [];
  await searchFiles([item("b.pdf")], "الكتاب", async (i) => texts[i.name] ?? null, (h) => ar.push(h));
  expect(ar[0]).toMatchObject({ page: 1, count: 2 });
});

test("a file's text is read once while it is unchanged", async () => {
  let reads = 0;
  const text = cachedText(async () => (reads++, ["x"]));
  await text(item("a"));
  await text(item("a"));
  await text(item("a", { openedAt: 2 }));
  expect(reads).toBe(2);
});

test("the next file is read while one is searched, and hits still come in order", async () => {
  const started: string[] = [];
  const done: Record<string, (t: string[]) => void> = {};
  const textOf = (i: RecentItem) => {
    started.push(i.name);
    return new Promise<string[] | null>((r) => (done[i.name] = r));
  };
  const hits: string[] = [];
  const run = searchFiles([item("a"), item("locked", { locked: true }), item("b"), item("c")], "word", textOf, (h) => hits.push(h.item.name));
  await Promise.resolve();
  expect(started).toEqual(["a", "b"]); // b (skipping the locked file) starts with a, c not yet
  done.b(["word"]);
  await new Promise((r) => setTimeout(r));
  expect(hits).toEqual([]); // b found, but a comes first
  done.a(["word"]);
  await new Promise((r) => setTimeout(r));
  expect(started).toEqual(["a", "b", "c"]);
  done.c(["nothing"]);
  expect(await run).toEqual({ searched: 3, failed: 1 });
  expect(hits).toEqual(["a", "b"]);
});

test("the texts are let go after a while without searches", async () => {
  vi.useFakeTimers();
  try {
    let reads = 0;
    const text = cachedText(async () => (reads++, ["x"]), 20, 1000);
    await text(item("a"));
    vi.advanceTimersByTime(999);
    await text(item("a"));
    expect(reads).toBe(1);
    vi.advanceTimersByTime(1000);
    await text(item("a"));
    expect(reads).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});
