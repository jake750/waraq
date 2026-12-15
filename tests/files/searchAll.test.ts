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
