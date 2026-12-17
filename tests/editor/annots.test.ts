// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFArray, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { importAnnots, parseDA, quadRects, rgbOfArray } from "../../src/editor/annots";
import { writeMarks, type EditorFonts } from "../../src/editor/write";
import type { Mark } from "../../src/editor/marks";

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts: EditorFonts = { arabic: woff("arabic"), latin: woff("latin") };
const blank = async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  return pdf.save();
};
// Read back, a mark also has the date it was saved (its /M).
const strip = (m: Mark) => ({ ...m, id: "", date: undefined });
const annotCount = async (b: Uint8Array) => {
  const a = (await PDFDocument.load(b)).getPage(0).node.lookup(PDFName.of("Annots"));
  return a instanceof PDFArray ? a.size() : 0;
};

const c = [0.9, 0.2, 0.2] as [number, number, number];
const marks: Mark[] = [
  { id: "h", page: 0, kind: "highlight", rects: [{ x: 50, y: 700, w: 100, h: 14 }], text: "hello", color: [1, 0.85, 0.2] },
  { id: "s", page: 0, kind: "strike", rects: [{ x: 50, y: 660, w: 100, h: 14 }], color: c },
  { id: "i", page: 0, kind: "ink", paths: [[[10, 10], [50, 60], [90, 20]]], color: c, width: 3, opacity: 0.4 },
  { id: "r", page: 0, kind: "rect", a: [100, 100], b: [200, 150], color: c, width: 2, fill: 0.25, dash: true },
  { id: "e", page: 0, kind: "ellipse", a: [100, 200], b: [200, 260], color: c, width: 6 },
  { id: "l", page: 0, kind: "arrow", a: [300, 100], b: [400, 180], color: c, width: 2 },
  { id: "n", page: 0, kind: "note", at: [500, 700], text: "ملاحظة", color: [1, 0.85, 0.2] },
  { id: "q", page: 0, kind: "squiggly", rects: [{ x: 50, y: 620, w: 100, h: 14 }], color: c },
  { id: "c", page: 0, kind: "rect", a: [300, 300], b: [400, 350], color: c, width: 2, cloud: true },
  { id: "k", page: 0, kind: "note", caret: true, at: [250, 500], text: "word", color: c },
];

test("marks saved by the editor come back as the same marks, and leave the file", async () => {
  const saved = await writeMarks(await blank(), marks, fonts, { flatten: false });
  const { bytes, marks: back } = await importAnnots(saved);
  expect(back.map(strip)).toEqual(marks.map(strip));
  expect(await annotCount(bytes)).toBe(0);
  // Writing them again gives the same file content as before (nothing doubled).
  expect(await annotCount(await writeMarks(bytes, back, fonts, { flatten: false }))).toBe(marks.length);
});

test("other readers' annotations: no RD, gray colours, FreeText; links and popups handled", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  const ctx = pdf.context;
  const popup = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Popup", Rect: [0, 0, 10, 10] }));
  const sq = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Square", Rect: [10, 10, 110, 60], C: [0.5], BS: { W: 4 }, Popup: popup }));
  const ft = ctx.register(ctx.obj({ Type: "Annot", Subtype: "FreeText", Rect: [100, 600, 300, 640], Contents: PDFString.of("Typed"), DA: PDFString.of("/Helv 14 Tf 0 0 1 rg"), Q: 1 }));
  const link = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 5, 5] }));
  const hidden = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Square", Rect: [0, 0, 50, 50], F: 2 }));
  page.node.set(PDFName.of("Annots"), ctx.obj([sq, popup, ft, link, hidden]));
  const { bytes, marks: back } = await importAnnots(await pdf.save());
  expect(back.map(strip)).toEqual([
    { id: "", page: 0, kind: "rect", a: [12, 12], b: [108, 58], color: [0.5, 0.5, 0.5], width: 4 },
    { id: "", page: 0, kind: "text", at: [102, 638], width: 196, text: "Typed", size: 14, color: [0, 0, 1], align: "center" },
  ]);
  expect(await annotCount(bytes)).toBe(2); // the link and the hidden square stay
});

test("a file with nothing to edit is passed through as is", async () => {
  const b = await blank();
  expect((await importAnnots(b)).bytes).toBe(b);
  const junk = new Uint8Array([1, 2, 3]);
  expect(await importAnnots(junk)).toEqual({ bytes: junk, marks: [] });
});

test("helpers", () => {
  expect(rgbOfArray([0, 0, 0, 1])).toEqual([0, 0, 0]);
  expect(rgbOfArray([])).toBeUndefined();
  expect(parseDA("0.2 g /Helv 9 Tf")).toEqual({ size: 9, color: [0.2, 0.2, 0.2] });
  expect(quadRects([10, 20, 30, 20, 10, 5, 30, 5])).toEqual([{ x: 10, y: 5, w: 20, h: 15 }]);
});

test("a form with marks: one parse serves the marks and the fields", async () => {
  const { listFields } = await import("../../src/editor/forms");
  const form = new Uint8Array(readFileSync("fixtures/form.pdf"));
  const withMarks = await writeMarks(form, [marks[0], marks[6]], fonts, { flatten: false });
  const parsed = await PDFDocument.load(withMarks.slice());
  const imp = await importAnnots(withMarks, parsed);
  expect(imp.marks.length).toBe(2);
  expect(imp.pdf).toBe(parsed);
  const shared = await listFields(withMarks, imp.pdf);
  expect(shared.length).toBeGreaterThan(0);
  expect(shared).toEqual(await listFields(withMarks));
});

test("a note's replies and review state are written as replies to it, and read back onto it", async () => {
  const note: Mark = {
    id: "n",
    page: 0,
    kind: "note",
    at: [100, 700],
    text: "هل هذا صحيح؟",
    color: [1, 0.8, 0],
    replies: [{ text: "نعم، راجعته", date: Date.UTC(2026, 11, 15, 9, 30) }, { text: "Thanks" }],
    status: "accepted",
  };
  const saved = await writeMarks(await blank(), [note], fonts, { flatten: true });
  const { bytes, marks: back } = await importAnnots(saved);
  expect(back).toHaveLength(1);
  expect(back[0]).toMatchObject({ kind: "note", text: "هل هذا صحيح؟", status: "accepted", replies: [{ text: "نعم، راجعته", date: Date.UTC(2026, 11, 15, 9, 30) }, { text: "Thanks" }] });
  // Nothing of the thread is left in the file the editor works on.
  const left = (await PDFDocument.load(bytes)).getPage(0).node.Annots();
  expect(left?.size() ?? 0).toBe(0);
});

test("a reply to an annotation the editor doesn't edit stays in the file", async () => {
  const pdf = await PDFDocument.load(await blank());
  const page = pdf.getPage(0);
  const link = pdf.context.register(pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10] }));
  page.node.addAnnot(link);
  page.node.addAnnot(pdf.context.register(pdf.context.obj({ Type: "Annot", Subtype: "Text", Rect: [0, 0, 10, 10], IRT: link, Contents: PDFString.of("about the link") })));
  const { marks } = await importAnnots(await pdf.save());
  expect(marks).toEqual([]);
});

test("a measure line is a dimension line in the file, labelled with its length, and reads back", async () => {
  const { measureLabel } = await import("../../src/editor/marks");
  expect(measureLabel([0, 0], [72, 0], "in")).toBe("1.00 in");
  expect(measureLabel([0, 0], [0, 72], "cm")).toBe("2.5 cm");
  expect(measureLabel([0, 0], [72 * 3, 72 * 4], "mm")).toBe("127 mm");
  const line: Mark = { id: "m", page: 0, kind: "line", a: [100, 100], b: [100 + 72 * 2, 100], color: [0, 0, 1], width: 1, measure: "cm" };
  const saved = await writeMarks(await blank(), [line], fonts, { flatten: false });
  const pdf = await PDFDocument.load(saved);
  const d = pdf.context.lookup(pdf.getPage(0).node.Annots()!.get(0)) as import("pdf-lib").PDFDict;
  expect(String(d.get(PDFName.of("IT")))).toBe("/LineDimension");
  expect((d.lookup(PDFName.of("Contents")) as import("pdf-lib").PDFHexString).decodeText()).toBe("5.1 cm");
  const { marks: back } = await importAnnots(saved);
  expect(back[0]).toMatchObject({ kind: "line", measure: "cm", a: [100, 100], b: [244, 100] });
});

test("a file attached as a comment is embedded, and comes back with the note", async () => {
  const bytes = new TextEncoder().encode("قائمة الأسعار, prices\n".repeat(50));
  const note: Mark = { id: "f", page: 0, kind: "note", at: [50, 750], text: "", color: [0.9, 0.9, 0.9], file: { name: "الأسعار.csv", bytes } };
  const saved = await writeMarks(await blank(), [note], fonts, { flatten: true });
  const pdf = await PDFDocument.load(saved);
  const d = pdf.context.lookup(pdf.getPage(0).node.Annots()!.get(0)) as import("pdf-lib").PDFDict;
  expect(String(d.get(PDFName.of("Subtype")))).toBe("/FileAttachment");
  const { marks: back } = await importAnnots(saved);
  expect(back[0]).toMatchObject({ kind: "note", text: "", file: { name: "الأسعار.csv" } });
  expect(new TextDecoder().decode((back[0] as { file: { bytes: Uint8Array } }).file.bytes)).toBe(new TextDecoder().decode(bytes));
});

test("pdf.js sees the attached file (its contents it leaves to other apps)", async () => {
  const { openPdf } = await import("../../src/pdf/openPdf");
  const note: Mark = { id: "f", page: 0, kind: "note", at: [50, 750], text: "price list", color: [1, 1, 1], file: { name: "prices.txt", bytes: new TextEncoder().encode("hello") } };
  const doc = await openPdf(await writeMarks(await blank(), [note], fonts, { flatten: false }));
  const [a] = await (await doc.getPage(1)).getAnnotations();
  expect(a.file.filename).toBe("prices.txt");
});

test("polygons and polylines (measured or not) are written with straight sides and read back", async () => {
  const pts: [number, number][] = [[100, 100], [244, 100], [244, 172]];
  const marks: Mark[] = [
    { id: "pg", page: 0, kind: "ink", paths: [pts], poly: "closed", color: [1, 0, 0], width: 1, measure: "cm" },
    { id: "pl", page: 0, kind: "ink", paths: [pts.map(([x, y]) => [x, y + 300] as [number, number])], poly: "open", color: [0, 0, 1], width: 3 },
  ];
  const out = await writeMarks(await blank(), marks, fonts, { flatten: false });
  const pdf = await PDFDocument.load(out);
  const subs = (pdf.getPage(0).node.Annots()?.asArray() ?? []).map((r) => (pdf.context.lookup(r) as never as { get(n: PDFName): PDFName }).get(PDFName.of("Subtype")).decodeText());
  expect(subs.sort()).toEqual(["PolyLine", "Polygon"]);
  const back = (await importAnnots(out)).marks;
  const pg = back.find((m) => m.kind === "ink" && m.poly === "closed");
  const pl = back.find((m) => m.kind === "ink" && m.poly === "open");
  expect(pg).toMatchObject({ paths: [pts], measure: "cm" });
  expect(pl).toMatchObject({ width: 3 });
  expect(pl && "measure" in pl).toBe(false);
});

it("keeps a markup's comment, replies and state apart from its words", async () => {
  const hl: Mark = { id: "h", page: 0, kind: "highlight", rects: [{ x: 100, y: 600, w: 200, h: 14 }], color: c, text: "الكتاب صديق", comment: "جملة افتتاحية قوية", replies: [{ text: "موافق" }], status: "accepted" };
  const out = await writeMarks(await blank(), [hl], fonts, { flatten: false });
  const { marks: back } = await importAnnots(out);
  expect(back).toHaveLength(1);
  expect(back[0]).toMatchObject({ kind: "highlight", text: "الكتاب صديق", comment: "جملة افتتاحية قوية", replies: [{ text: "موافق" }], status: "accepted" });
});

it("writes replace text as a caret with the strike-out grouped under it, and reads it back as one mark", async () => {
  const st: Mark = { id: "s", page: 0, kind: "strike", rects: [{ x: 100, y: 600, w: 120, h: 14 }], color: c, text: "الورقة", replace: "الصفحة" };
  const out = await writeMarks(await blank(), [st], fonts, { flatten: false });
  const page = (await PDFDocument.load(out)).getPage(0);
  const annots = (page.node.lookup(PDFName.of("Annots")) as PDFArray).asArray().map((r) => page.doc.context.lookup(r) as import("pdf-lib").PDFDict);
  const caret = annots.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/Caret")!;
  const strike = annots.find((d) => d.get(PDFName.of("Subtype"))?.toString() === "/StrikeOut")!;
  expect(caret).toBeDefined();
  expect(strike.get(PDFName.of("RT"))?.toString()).toBe("/Group");
  expect(page.doc.context.lookup(strike.get(PDFName.of("IRT")))).toBe(caret);
  // Arabic words end on the left: the caret sits at the strike's left edge.
  const rect = (caret.lookup(PDFName.of("Rect")) as PDFArray).asArray().map((n) => Number(n.toString()));
  expect(Math.abs((rect[0] + rect[2]) / 2 - 100)).toBeLessThan(1);
  const { marks: back } = await importAnnots(out);
  expect(back).toHaveLength(1);
  expect(back[0]).toMatchObject({ kind: "strike", text: "الورقة", replace: "الصفحة" });
});

it("writes a colour's meaning as the comment's subject", async () => {
  const hl: Mark = { id: "h", page: 0, kind: "highlight", rects: [{ x: 100, y: 600, w: 200, h: 14 }], color: [1, 1, 0], text: "x" };
  const out = await writeMarks(await blank(), [hl], fonts, { flatten: false, colorNames: { "#ffff00": "حوار" } });
  const page = (await PDFDocument.load(out)).getPage(0);
  const d = page.doc.context.lookup((page.node.lookup(PDFName.of("Annots")) as PDFArray).get(0)) as import("pdf-lib").PDFDict;
  expect((d.lookup(PDFName.of("Subj")) as import("pdf-lib").PDFHexString).decodeText()).toBe("حوار");
});

test("who wrote a comment and each reply (/T) survives opening and saving again", async () => {
  const note: Mark = { id: "n", page: 0, kind: "note", at: [100, 700], text: "راجع هذا", color: [1, 0.8, 0], author: "سارة", replies: [{ text: "تم", author: "Omar" }] };
  const mark: Mark = { id: "h", page: 0, kind: "highlight", rects: [{ x: 50, y: 600, w: 100, h: 14 }], color: [1, 0.85, 0.2], author: "Lina" };
  const { marks: back } = await importAnnots(await writeMarks(await blank(), [note, mark], fonts, { flatten: false }));
  expect(back.find((m) => m.kind === "note")).toMatchObject({ author: "سارة", replies: [{ text: "تم", author: "Omar" }] });
  expect(back.find((m) => m.kind === "highlight")).toMatchObject({ author: "Lina" });
});

test("a comment keeps the date it came with until it is changed", async () => {
  const { historyReduce, emptyHistory } = await import("../../src/editor/history");
  const old = Date.UTC(2025, 2, 4, 10, 0);
  const note: Mark = { id: "n", page: 0, kind: "note", at: [100, 700], text: "قديم", color: [1, 0.8, 0], date: old };
  const { marks: back } = await importAnnots(await writeMarks(await blank(), [note], fonts, { flatten: false }));
  expect(back[0].date).toBe(old);
  // Changed here: the date goes, and the next save writes the time of saving.
  const h = historyReduce(historyReduce(emptyHistory, { type: "reset", marks: back }), { type: "update", id: back[0].id, patch: { text: "جديد" } });
  expect(h.present[0].date).toBeUndefined();
});
