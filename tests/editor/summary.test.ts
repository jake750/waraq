// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { commentSummary, commentsOf, entryText, type SummaryStrings } from "../../src/editor/summary";
import { openPdf } from "../../src/pdf/openPdf";
import type { Mark } from "../../src/editor/marks";

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts = { arabic: woff("arabic"), latin: woff("latin") };
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const s: SummaryStrings = {
  title: "Comments",
  page: (n) => `Page ${n}`,
  more: "continued",
  label: (m) => m.kind,
  status: (m) => (m.kind === "note" && m.status ? m.status : null),
};
const note: Mark = { id: "n", page: 1, kind: "note", at: [100, 700], text: "Is this right?", color: [1, 1, 0], replies: [{ text: "Checked" }], status: "accepted" };

test("only comments are listed, each with its replies and state", () => {
  const marks: Mark[] = [
    note,
    { id: "i", page: 0, kind: "image", box: { x: 0, y: 0, w: 1, h: 1 }, bytes: PNG, fmt: "png" },
    { id: "l", page: 0, kind: "rect", a: [0, 0], b: [1, 1], color: [0, 0, 1], width: 1, link: { page: 0 } },
    { id: "o", page: 0, kind: "text", at: [0, 0], width: 10, text: "ocr", size: 10, color: [0, 0, 0], align: "start", invisible: true },
  ];
  expect(commentsOf(marks).map((m) => m.id)).toEqual(["n"]);
  expect(entryText(note, 2, s)).toBe("2. note\nIs this right?\n— Checked\n[accepted]");
});

test("a page with comments, and one with many continues on another page", async () => {
  const many: Mark[] = Array.from({ length: 40 }, (_, i) => ({ id: `h${i}`, page: 0, kind: "highlight", rects: [{ x: 50, y: 700 - i * 15, w: 200, h: 12 }], color: [1, 1, 0], text: `Highlight number ${i} with a few words of comment` }));
  const out = await commentSummary([...many, note], 3, async () => ({ png: PNG, w: 300, h: 400, toPx: (x, y) => [x / 2, 400 - y / 2] }), fonts, s);
  const pdf = await PDFDocument.load(out);
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3); // page 1 (and its continuation), page 2; page 3 has none
  const doc = await openPdf(out);
  const last = await doc.getPage(doc.numPages);
  const words = (await last.getTextContent()).items.map((it) => ("str" in it ? it.str : "")).join(" ");
  expect(words).toContain("Page 2");
  expect(words).toContain("Checked");
});

test("a markup is listed with its words in quotes, then its comment or replacement, then its replies", () => {
  const hl: Mark = { id: "h", page: 0, kind: "highlight", rects: [{ x: 0, y: 0, w: 10, h: 10 }], color: [1, 1, 0], text: "the opening line", comment: "Strong start", replies: [{ text: "Agreed" }] };
  expect(entryText(hl, 1, s)).toBe("1. highlight\n«the opening line»\nStrong start\n— Agreed");
  const rp: Mark = { id: "r", page: 0, kind: "strike", rects: [{ x: 0, y: 0, w: 10, h: 10 }], color: [1, 0, 0], text: "teh", replace: "the" };
  expect(entryText(rp, 2, s)).toBe("2. strike\n«teh»\n→ the");
  // Who wrote it, when the file says.
  expect(entryText({ ...hl, author: "Sara", replies: [{ text: "Agreed", author: "Omar" }] }, 1, s)).toBe("1. highlight · Sara\n«the opening line»\nStrong start\n— Omar: Agreed");
  expect(commentsOf([hl, rp])).toHaveLength(2);
});
