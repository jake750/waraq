import { openPdf } from "../src/pdf/openPdf";
import { buildPageLayout, buildPageText, findMatches, firstHitFrom, pageLayout, pageText, type GlyphItem } from "../src/text/search";
import { fx, readFixtureText } from "./helpers";

const L = { loose: true, caseSensitive: false };
const S = { loose: false, caseSensitive: false };

test("loose maps back to original offsets", () =>
  expect(findMatches(["قال الْكِتَابُ مفيد"], "الكتاب", L)).toEqual([{ page: 0, start: 4, end: 14 }]));

test("strict needs the vowels", () => expect(findMatches(["قال الْكِتَابُ مفيد"], "الكتاب", S)).toEqual([]));

test("case-insensitive english, all pages", () =>
  expect(findMatches(["a Lighthouse", "x", "lighthouse lighthouse"], "LIGHTHOUSE", S)).toEqual([
    { page: 0, start: 2, end: 12 },
    { page: 2, start: 0, end: 10 },
    { page: 2, start: 11, end: 21 },
  ]));

test("empty query", () => expect(findMatches(["abc"], "  ", L)).toEqual([]));

// ---- line rebuilding from positioned glyphs (visual order → reading order) ----

const item = (str: string, x: number, w: number, y = 700, dir = "ltr"): GlyphItem => ({
  str,
  dir,
  width: w,
  height: 12,
  hasEOL: false,
  transform: [12, 0, 0, 12, x, y],
});

test("arabic word drawn in visual order", () =>
  expect(buildPageText([item("باتك", 0, 40)])).toBe("كتاب"));

test("pdf.js rtl items are already logical", () =>
  expect(buildPageText([item("كتاب", 0, 40, 700, "rtl")])).toBe("كتاب"));

test("marks attach to their letter by position", () =>
  expect(
    buildPageText([
      item("ب", 0, 10),
      item("َ", 4, 0),
      item("ت", 10, 10),
      item("َ", 14, 0),
      item("ك", 20, 10),
      item("َ", 24, 0),
    ]),
  ).toBe("كَتَبَ"));

test("english inside arabic keeps its order", () =>
  expect(
    buildPageText([item("ديدج", 0, 40), item(" ", 40, 10), item("PDF", 50, 30), item(" ", 80, 10), item("فلم", 90, 30)]),
  ).toBe("ملف PDF جديد"));

test("presentation forms become normal letters", () =>
  expect(buildPageText([item("ﻻ", 0, 10), item(" ", 10, 4), item("ﺎﺘﻜ", 14, 30)])).toBe("كتا لا"));

test("lines by baseline, null glyphs dropped", () =>
  expect(buildPageText([item("World", 0, 50, 680), item("Hel\u0000lo", 0, 50, 700)])).toBe("Hello\nWorld"));

test("english text stays as is", () =>
  expect(buildPageText([item("The", 0, 30), item(" ", 30, 5), item("sea", 35, 30)])).toBe("The sea"));

test("narrow arabic word gaps without a space glyph are spaces", () =>
  // One glyph per item, right to left, 0.25em between words (Noto Naskh's space), as Word writes it.
  expect(buildPageText([item("ﻚ", 0, 6), item("ﻠ", 6, 4), item("ﺷ", 10, 6), item("ﻗ", 19, 6)])).toBe("ق شلك"));

test("glyphs without a unicode value (control codes) leave no junk", () =>
  expect(buildPageText([item("\u0005", 0, 10), item("ﺍ", 10, 4)])).toBe("ا"));

// ---- real fixtures ----

test("arabic fixture page 1 text matches its source", async () => {
  const doc = await openPdf(fx("arabic-book.pdf"));
  const flat = (s: string) => s.replace(/\s+/g, " ").trim();
  expect(flat(await pageText(doc, 0))).toContain(flat(readFixtureText("arabic-book.source.txt").split("\n")[0]));
});

test("english fixture: 3 hits on 3 pages", async () => {
  const doc = await openPdf(fx("english-two-column.pdf"));
  const pages = await Promise.all([0, 1, 2].map((i) => pageText(doc, i)));
  expect(findMatches(pages, "lighthouse", S).map((m) => m.page)).toEqual([0, 1, 2]);
});

// ---- character boxes (for search highlights) ----

test("boxes follow the reading order", () => {
  const l = buildPageLayout([item("باتك", 0, 40)]);
  expect(l.text).toBe("كتاب");
  expect(l.boxes.map((b) => b.x)).toEqual([30, 20, 10, 0]);
});

test("one box per character, spaces and line breaks included", () => {
  const l = buildPageLayout([item("The", 0, 30), item(" ", 30, 5), item("sea", 35, 30), item("Up", 0, 20, 680)]);
  expect(l.text).toBe("The sea\nUp");
  expect(l.boxes).toHaveLength(l.text.length);
  expect(l.boxes[4].x).toBe(35);
  expect(l.boxes[8].y).toBeLessThan(l.boxes[0].y);
});

// ---- mixed directions (LibreOffice/Word output) ----

test("arabic word inside an english line reads right to left", () =>
  expect(
    buildPageText([item("mixes English with", 0, 180), item(" ", 180, 5), item("ةيبرعلا", 185, 60), item(" ", 245, 5), item("in", 250, 20)]),
  ).toBe("mixes English with العربية in"));

test("two arabic words inside an english line keep their order", () =>
  expect(
    buildPageText([item("please see", 0, 100), item(" ", 100, 5), item("صنلا", 105, 30), item(" ", 135, 5), item("ةيبرعلا", 140, 60), item(" ", 200, 5), item("here", 205, 40)]),
  ).toBe("please see العربية النص here"));

test("separate numbers in an arabic line keep their order", () =>
  expect(
    buildPageText([item("50", 0, 20), item(" ", 20, 5), item("10", 25, 20), item(" ", 45, 5), item("قرو", 50, 30)]),
  ).toBe("ورق 10 50"));

test("a decimal number in an arabic line stays whole", () =>
  expect(buildPageText([item("1.5", 0, 30), item(" ", 30, 5), item("ةخسن", 35, 40)])).toBe("نسخة 1.5"));

test("latin word followed by a number in an arabic line", () =>
  expect(
    buildPageText([item("PDF", 0, 30), item(" ", 30, 5), item("2", 35, 10), item(" ", 45, 5), item("ديدجلا فلملا", 50, 100)]),
  ).toBe("الملف الجديد PDF 2"));

test("libreoffice pdf: ligatures, mixed lines and tables read correctly", async () => {
  const doc = await openPdf(fx("office/sample-lo.pdf"));
  const flat = (await pageText(doc, 0)).replace(/\s+/g, " ");
  expect(flat).toContain("تقرير الربع الأول");
  expect(flat).toContain("لاختبار تحويل المستندات العربية");
  expect(flat).toContain("This paragraph mixes English with العربية in one line.");
  expect(flat).toContain("ورق 10 50");
  expect(flat).toContain("حبر 2 30");
});

test("the layout notes where glyphs without a unicode value were", () =>
  expect(buildPageLayout([item("\u0005", 0, 10), item("ﺍ", 10, 4)]).missing).toEqual([1]));

test("whole words only: a hit inside a longer word is skipped, Arabic and Latin alike", () => {
  const opts = { loose: true, caseSensitive: false, wholeWord: true };
  expect(findMatches(["the cat sat on a category"], "cat", opts)).toEqual([{ page: 0, start: 4, end: 7 }]);
  // "كتاب" inside "الكتاب" or "كتابة" is not the word; on its own, or before punctuation, it is.
  const text = "الكتاب كتابة، وهذا كتاب. كتاب";
  const hits = findMatches([text], "كتاب", opts).map((m) => text.slice(m.start, m.end));
  expect(hits).toEqual(["كتاب", "كتاب"]);
  // Vowel marks on the word don't make it part of a longer word.
  expect(findMatches(["قرأ كِتَابًا"], "كتابا", opts)).toHaveLength(1);
  expect(findMatches(["the cat sat on a category"], "cat", { loose: true, caseSensitive: false })).toHaveLength(2);
});

test("a phrase matches across a line break and doubled spaces", () => {
  const text = "the quick\nbrown  fox";
  expect(findMatches([text], "quick brown", S).map((m) => text.slice(m.start, m.end))).toEqual(["quick\nbrown"]);
  expect(findMatches([text], "brown fox", L).map((m) => text.slice(m.start, m.end))).toEqual(["brown  fox"]);
  expect(findMatches([text], "quick   brown", S)).toHaveLength(1);
});

test("loose search: ة and ه, Arabic-Indic and Persian digits", () => {
  const text = "المدرسة في سنة ٢٠٢٤ وصفحة ۳";
  const hits = (q: string) => findMatches([text], q, L).map((m) => text.slice(m.start, m.end));
  expect(hits("مدرسه")).toEqual(["مدرسة"]);
  expect(hits("2024")).toEqual(["٢٠٢٤"]);
  expect(hits("صفحه 3")).toEqual(["صفحة ۳"]);
  expect(findMatches([text], "2024", S)).toEqual([]);
});

test("a new search starts at the page being read", () => {
  const hits = [0, 2, 7, 9].map((page) => ({ page, start: 0, end: 1 }));
  expect(firstHitFrom(hits, 5, false)).toBe(2);
  expect(firstHitFrom(hits, 0, false)).toBe(0);
  // Nothing yet at or after page 12: wait while scanning, wrap to the first once done.
  expect(firstHitFrom(hits, 12, false)).toBe(-1);
  expect(firstHitFrom(hits, 12, true)).toBe(0);
  expect(firstHitFrom([], 3, true)).toBe(-1);
});

describe("pageLayout cache", () => {
  const fakeDoc = () => {
    const reads: number[] = [];
    const doc = {
      getPage: async (n: number) => ({
        getTextContent: async () => (reads.push(n), { items: [{ str: `p${n}`, dir: "ltr", width: 10, height: 10, transform: [10, 0, 0, 10, 0, 0], hasEOL: false }] }),
        cleanup: () => {},
      }),
    };
    return { doc: doc as unknown as Parameters<typeof pageLayout>[0], reads };
  };
  it("reads a page's text from pdf.js once, however often it is asked for", async () => {
    const { doc, reads } = fakeDoc();
    const [a, b] = await Promise.all([pageLayout(doc, 0), pageLayout(doc, 0)]);
    expect(await pageText(doc, 0)).toBe(a.text);
    expect(a).toBe(b);
    expect(reads).toEqual([1]);
  });
  it("keeps only the last pages, dropping the least recently used", async () => {
    const { doc, reads } = fakeDoc();
    for (let i = 0; i < 30; i++) await pageLayout(doc, i);
    await pageLayout(doc, 29); // kept
    await pageLayout(doc, 0); // dropped long ago: read again
    expect(reads.filter((n) => n === 30)).toHaveLength(1);
    expect(reads.filter((n) => n === 1)).toHaveLength(2);
  });
});

test("a fold cache gives the same hits and keeps one way of folding", () => {
  const cache = new Map();
  const pages = ["قال الْكِتَابُ مفيد", "Straße İstanbul ISTANBUL"];
  expect(findMatches(pages, "الكتاب", L, cache)).toEqual(findMatches(pages, "الكتاب", L));
  expect(findMatches(pages, "istanbul", L, cache)).toEqual(findMatches(pages, "istanbul", L));
  expect(cache.size).toBe(1);
  expect(cache.values().next().value.size).toBe(2);
  // Other options: the old folds go, the hits stay right.
  expect(findMatches(pages, "ISTANBUL", { loose: false, caseSensitive: true }, cache)).toEqual([{ page: 1, start: 16, end: 24 }]);
  expect(cache.size).toBe(1);
});

test("digits and latin words inside one pdf.js rtl item keep the order they were drawn in", () => {
  expect(buildPageText([item("رقم ١٢٣ هنا", 0, 110, 700, "rtl")])).toBe("رقم ١٢٣ هنا");
  expect(buildPageText([item("السعر 10.5 دينار", 0, 160, 700, "rtl")])).toBe("السعر 10.5 دينار");
  expect(buildPageText([item("افتح ملف PDF file الآن", 0, 220, 700, "rtl")])).toBe("افتح ملف PDF file الآن");
});

test("brackets in arabic, drawn mirrored, read as the ones they stand for", () =>
  expect(buildPageText([item("يل", 0, 20), item(" ", 20, 5), item("(", 25, 5), item("ابحرم", 30, 50), item(")", 80, 5), item(" لاق", 85, 40)])).toBe("قال (مرحبا) لي"));
