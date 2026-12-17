import { PDFDocument, StandardFonts } from "pdf-lib";
import { openPdf } from "../../src/pdf/openPdf";
import { destTop, headingOutline, headingsFromLayouts as found, shownOutline } from "../../src/reader/outline";
import type { OutlineItem } from "../../src/reader/outline";

/** Built headings without their heights (tested on their own below). */
const headingsFromLayouts = (pages: PageLayout[]) => found(pages).map(({ top: _top, ...r }) => r);
const untopped = (items: OutlineItem[]) => items.map(({ top: _top, ...r }) => r);
import type { PageLayout } from "../../src/text/search";

/** A page layout from lines of [text, font size], top to bottom. */
function page(lines: [string, number][]): PageLayout {
  let text = "";
  const boxes: PageLayout["boxes"] = [];
  let y = 800;
  for (const [t, size] of lines) {
    if (text) {
      text += "\n";
      boxes.push({ x: 0, y, w: 0, h: size * 1.1 });
    }
    y -= size * 1.5;
    for (let i = 0; i < t.length; i++) boxes.push({ x: i * size * 0.5, y, w: size * 0.5, h: size * 1.1 });
    text += t;
  }
  return { text, boxes };
}

const body = "Body text that runs on for a while, as paragraphs do in a book.";

test("headings are lines clearly larger than the body, with levels by size", () => {
  const out = headingsFromLayouts([
    page([["Part One", 24], ["Chapter 1", 18], [body, 11], [body, 11]]),
    page([[body, 11], ["Chapter 2", 18], [body, 11], ["12", 18]]),
  ]);
  expect(out).toEqual([
    { title: "Part One", page: 1, depth: 0 },
    { title: "Chapter 1", page: 1, depth: 1 },
    { title: "Chapter 2", page: 2, depth: 1 },
  ]);
});

test("a heading that wraps is one entry; Arabic headings work the same", () => {
  const out = headingsFromLayouts([page([["الفصل الأول:", 20], ["البداية", 20], [body, 11], [body, 11]])]);
  expect(out).toEqual([{ title: "الفصل الأول: البداية", page: 1, depth: 0 }]);
});

test("a paragraph set as large as the headings is not a heading", () => {
  const big = "A paragraph set large, line after line";
  const out = headingsFromLayouts([page([["Chapter 1", 18], [body, 11], [big, 18], [big, 18], [big, 18], [body, 11], [body, 11], [body, 11]])]);
  expect(out).toEqual([{ title: "Chapter 1", page: 1, depth: 0 }]);
});

test("running heads repeated on many pages, and documents without bigger text, give nothing", () => {
  const pages = Array.from({ length: 5 }, () => page([["Annual Report", 16], [body, 11], [body, 11]]));
  expect(headingsFromLayouts(pages)).toEqual([]);
  expect(headingsFromLayouts([page([[body, 11], [body, 11]])])).toEqual([]);
  expect(headingsFromLayouts([{ text: "", boxes: [] }])).toEqual([]);
});

test("headingOutline reads a real PDF", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const title of ["Introduction", "Methods"]) {
    const p = pdf.addPage([400, 400]);
    p.drawText(title, { x: 20, y: 350, size: 22, font });
    for (let i = 0; i < 6; i++) p.drawText("Ordinary text of the page body " + i, { x: 20, y: 300 - i * 16, size: 11, font });
  }
  const doc = await openPdf(await pdf.save());
  expect(untopped(await headingOutline(doc))).toEqual([
    { title: "Introduction", page: 1, depth: 0 },
    { title: "Methods", page: 2, depth: 0 },
  ]);
});

test("headingOutline stops reading pages once it is no longer wanted", async () => {
  const doc = { numPages: 50 } as never;
  let reads = 0;
  let wanted = true;
  const read = async () => {
    if (++reads === 3) wanted = false;
    return { text: "", boxes: [] };
  };
  await expect(headingOutline(doc, read, () => wanted)).rejects.toThrow("cancelled");
  expect(reads).toBe(3);
});

describe("shownOutline", () => {
  const items = [
    { title: "المقدمة", page: 1, depth: 0 },
    { title: "أهداف البحث", page: 2, depth: 1 },
    { title: "Chapter two", page: 5, depth: 0 },
    { title: "Methods", page: 6, depth: 1 },
  ];
  it("shows every entry by default", () => {
    expect(shownOutline(items, { topOnly: false, query: "", here: 0 })).toHaveLength(4);
  });
  it("keeps the chapters and the entry you're in when folded", () => {
    expect(shownOutline(items, { topOnly: true, query: "", here: 3 }).map((x) => x.i)).toEqual([0, 2, 3]);
  });
  it("filters by the words typed, whatever the hamza", () => {
    expect(shownOutline(items, { topOnly: true, query: "اهداف", here: 0 }).map((x) => x.i)).toEqual([1]);
    expect(shownOutline(items, { topOnly: false, query: "chapter", here: 0 }).map((x) => x.i)).toEqual([2]);
  });
});

test("destTop reads the height an explicit destination points at", () => {
  const ref = { num: 4, gen: 0 };
  expect(destTop([ref, { name: "XYZ" }, 72, 640, 0])).toBe(640);
  expect(destTop([ref, { name: "FitH" }, 500])).toBe(500);
  expect(destTop([ref, { name: "FitBH" }, 300])).toBe(300);
  expect(destTop([ref, { name: "FitR" }, 10, 20, 300, 400])).toBe(400);
  // /Fit and an XYZ with a null top keep the page's own top.
  expect(destTop([ref, { name: "Fit" }])).toBeUndefined();
  expect(destTop([ref, { name: "XYZ" }, null, null, null])).toBeUndefined();
});

test("a heading found in the text points just over its first line", () => {
  const [h] = found([page([["Chapter 1", 18], [body, 11], [body, 11]])]);
  // The line's box sits at y 773 (800 - 18 × 1.5); the top is a font size over it.
  expect(h.top).toBe(Math.round(773 + 18 * 1.1));
});
