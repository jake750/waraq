// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { changeMarks, compareLayouts, diffKeys, wordsOf } from "../../src/tools/compare";
import { pageLayout, type PageLayout } from "../../src/text/search";
import { openPdf } from "../../src/pdf/openPdf";
import { importAnnots } from "../../src/editor/annots";
import { writeMarks, type EditorFonts } from "../../src/editor/write";

/** A one-line page whose letters are 10 points wide, left to right from x = 0. */
const page = (text: string): PageLayout => ({ text, boxes: Array.from(text, (_, i) => ({ x: i * 10, y: 100, w: 10, h: 12 })) });

test("Myers finds the fewest edits, with where each run starts", () => {
  expect(diffKeys("a b c d".split(" "), "a x c d e".split(" "))).toEqual([
    { del: [1], add: [1], atA: 1, atB: 1 },
    { del: [], add: [4], atA: 4, atB: 4 },
  ]);
  expect(diffKeys([], ["a"])).toEqual([{ del: [], add: [0], atA: 0, atB: 0 }]);
  expect(diffKeys(["a"], ["a"])).toEqual([]);
  expect(diffKeys("a b c".split(" "), "x y z".split(" "), 1)).toBeNull();
});

test("words are compared with Arabic folded, case and edge punctuation ignored", () => {
  const ws = wordsOf([page("أحمد، Hello")]);
  expect(ws.map((w) => w.key)).toEqual(["احمد", "hello"]);
  const c = compareLayouts([page("قال أحمد: Hello world")], [page("قال احمد Hello World")])!;
  expect(c.changes).toEqual([]);
});

test("changes across pages, with counts and the pages they sit on", () => {
  const c = compareLayouts([page("one two three"), page("four five six")], [page("one two three"), page("four 5 six seven")])!;
  expect(c.added).toBe(2);
  expect(c.removed).toBe(1);
  expect(c.changes.map(({ pageA, pageB, removed, added }) => ({ pageA, pageB, removed, added }))).toEqual([
    { pageA: 1, pageB: 1, removed: "five", added: "5" },
    { pageA: 1, pageB: 1, removed: "", added: "seven" },
  ]);
});

test("the marked copy: added words highlighted (with what they replaced), a caret where words went", () => {
  const a = [page("keep this old text here")];
  const b = [page("keep new text here")];
  const c = compareLayouts(a, b)!;
  const marks = changeMarks(c, b, (s) => `Removed: ${s}`);
  expect(marks).toHaveLength(1);
  expect(marks[0]).toMatchObject({ kind: "highlight", page: 0, text: "Removed: this old" });
  const r = (marks[0] as { rects: { x: number; w: number }[] }).rects[0];
  expect([r.x, r.w]).toEqual([50, 30]); // "new" = letters 5..7
  const only = compareLayouts([page("a b c d")], [page("a d")])!;
  const [caret] = changeMarks(only, [page("a d")], (s) => s);
  expect(caret).toMatchObject({ kind: "note", caret: true, text: "b c", at: [20, 100] }); // before "d"
});

test("a long document with scattered edits is compared quickly", () => {
  const a = Array.from({ length: 20000 }, (_, i) => `w${i % 997}x${i}`);
  const b = a.filter((_, i) => i % 400 !== 7).map((w, i) => (i % 500 === 3 ? w + "!" : w));
  const t0 = performance.now();
  const h = diffKeys(a, b)!;
  expect(h.length).toBeGreaterThan(80);
  expect(performance.now() - t0).toBeLessThan(2000);
});

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts: EditorFonts = { arabic: woff("arabic"), latin: woff("latin") };

test("a real Arabic book: an older text with words changed gives a marked copy with those notes", async () => {
  const bytes = new Uint8Array(readFileSync("fixtures/arabic-book.pdf"));
  const doc = await openPdf(bytes.slice());
  const newer = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => pageLayout(doc, i)));
  // The "older" version: page 1 had two different words and one more word.
  const words = newer[0].text.split(" ");
  const older = newer.map((l) => ({ ...l }));
  older[0] = { ...older[0], text: [...words.slice(0, 3), "قديمة", ...words.slice(4, 8), "زائدة", ...words.slice(8)].join(" ") };
  const c = compareLayouts(older, newer)!;
  expect(c.changes).toHaveLength(2);
  expect(c.changes[0]).toMatchObject({ pageB: 0, removed: "قديمة", added: words[3] });
  expect(c.changes[1]).toMatchObject({ removed: "زائدة", added: "" });
  const marks = changeMarks(c, newer, (s) => `حُذف: ${s}`);
  expect(marks.map((m) => m.kind)).toEqual(["highlight", "note"]);
  const out = await writeMarks(bytes, marks, fonts, { flatten: false });
  const back = (await importAnnots(out)).marks;
  expect(back.find((m) => m.kind === "highlight")).toMatchObject({ text: "حُذف: قديمة" });
  expect(back.find((m) => m.kind === "note")).toMatchObject({ caret: true, text: "حُذف: زائدة" });
});
