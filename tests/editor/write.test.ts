// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRawStream, decodePDFRawStream, degrees } from "pdf-lib";
import { writeMarks, type EditorFonts } from "../../src/editor/write";
import type { Mark } from "../../src/editor/marks";
import { openPdf } from "../../src/pdf/openPdf";
import { pageLayout, pageText } from "../../src/text/search";
import { fx, withOrientation } from "../helpers";

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts: EditorFonts = { arabic: woff("arabic"), latin: woff("latin") };

async function blank(rotate = 0): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]).setRotation(degrees(rotate));
  return pdf.save();
}
const subtypes = async (b: Uint8Array) => {
  const page = (await PDFDocument.load(b)).getPage(0);
  const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  return annots ? annots.asArray().map((r) => String(page.doc.context.lookup(r)?.toString().match(/\/Subtype \/(\w+)/)?.[1])) : [];
};

const base = { page: 0, color: [1, 0.85, 0.2] as [number, number, number] };
/** An appearance stream's content, uncompressed. */
const apText = (s: PDFRawStream) => new TextDecoder().decode(decodePDFRawStream(s).decode());
const all: Mark[] = [
  { ...base, id: "h", kind: "highlight", rects: [{ x: 50, y: 700, w: 100, h: 14 }], text: "x" },
  { ...base, id: "u", kind: "underline", rects: [{ x: 50, y: 680, w: 100, h: 14 }] },
  { ...base, id: "s", kind: "strike", rects: [{ x: 50, y: 660, w: 100, h: 14 }] },
  { ...base, id: "i", kind: "ink", paths: [[[10, 10], [50, 60], [90, 20]]], width: 2 },
  { ...base, id: "r", kind: "rect", a: [100, 100], b: [200, 150], width: 2 },
  { ...base, id: "e", kind: "ellipse", a: [100, 200], b: [200, 260], width: 2 },
  { ...base, id: "l", kind: "arrow", a: [300, 100], b: [400, 180], width: 2 },
  { ...base, id: "n", kind: "note", at: [500, 700], text: "ملاحظة مهمة" },
  { id: "img", page: 0, kind: "image", box: { x: 300, y: 300, w: 60, h: 40 }, bytes: fx("office/sample.png"), fmt: "png" },
];

test("each mark becomes its standard annotation, with an appearance", async () => {
  const out = await writeMarks(await blank(), all, fonts, { flatten: false });
  expect(await subtypes(out)).toEqual(["Highlight", "Underline", "StrikeOut", "Ink", "Square", "Circle", "Line", "Text", "Stamp"]);
  const doc = await openPdf(out);
  const annots = await (await doc.getPage(1)).getAnnotations();
  expect(annots.every((a) => a.hasAppearance || a.subtype === "Text")).toBe(true);
  expect(annots.find((a) => a.subtype === "Text")?.contentsObj?.str).toBe("ملاحظة مهمة");
});

test("flatten draws everything into the page and leaves only notes", async () => {
  const out = await writeMarks(await blank(), all, fonts, { flatten: true });
  expect(await subtypes(out)).toEqual(["Text"]);
});

test("the input bytes are not changed", async () => {
  const input = await blank();
  const copy = input.slice();
  await writeMarks(input, all, fonts, { flatten: true });
  expect(input).toEqual(copy);
});

const text = (t: string, width = 400): Extract<Mark, { kind: "text" }> => ({ id: "t", page: 0, kind: "text", at: [50, 750], width, text: t, size: 16, color: [0, 0, 0], align: "start" });

test("an arabic/english text box reads back in logical order", async () => {
  const out = await writeMarks(await blank(), [text("ملف PDF جديد رقم 10")], fonts, { flatten: false });
  expect(await pageText(await openPdf(out), 0)).toBe("ملف PDF جديد رقم 10");
});

test("long text wraps to the box width and keeps lines in order", async () => {
  const out = await writeMarks(await blank(), [text("الكتاب صديق لا يمل يفتح لك أبوابه كلما عدت إليه", 120)], fonts, { flatten: false });
  const t = await pageText(await openPdf(out), 0);
  expect(t.split("\n").length).toBeGreaterThan(1);
  expect(t.replace(/\n/g, " ")).toBe("الكتاب صديق لا يمل يفتح لك أبوابه كلما عدت إليه");
});

test("text on a rotated page runs along the displayed page, upright", async () => {
  const out = await writeMarks(await blank(90), [{ ...text("Hello مرحبا"), at: [100, 100] }], fonts, { flatten: false });
  const doc = await openPdf(out);
  const items = (await (await doc.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[];
  const drawn = items.filter((i) => i.str.trim());
  // Page /Rotate 90: "right" on screen is +y in PDF space, so glyphs are rotated 90° and advance along y.
  expect(drawn.every((i) => Math.abs(i.transform[0]) < 0.01 && i.transform[1] > 0)).toBe(true);
  const byY = [...drawn].sort((a, b) => a.transform[5] - b.transform[5]);
  expect(byY[0].str).toContain("Hello");
  expect(byY.map((i) => i.transform[4]).every((x) => Math.abs(x - byY[0].transform[4]) < 0.01)).toBe(true);
});

test("protected PDFs are refused", async () => {
  await expect(writeMarks(fx("password.pdf"), all, fonts, { flatten: false })).rejects.toMatchObject({ code: "protected" });
});

test("a sideways-stored phone photo is drawn turned upright into its box", async () => {
  const photo: Mark = { id: "p", page: 0, kind: "image", box: { x: 300, y: 300, w: 60, h: 40 }, bytes: withOrientation(6), fmt: "jpg" };
  const out = await writeMarks(await blank(), [photo], fonts, { flatten: false });
  const page = (await PDFDocument.load(out)).getPage(0);
  const annot = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)!.lookup(0, PDFDict);
  const ap = annot.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  expect(apText(ap)).toContain("0 -40 60 0 300 340 cm");
});

test("pen strokes are saved as the same smooth curve the editor shows", async () => {
  const ink: Mark = { ...base, id: "i", kind: "ink", paths: [[[10, 10], [50, 60], [90, 20], [130, 70]]], width: 2 };
  const out = await writeMarks(await blank(), [ink], fonts, { flatten: false });
  const page = (await PDFDocument.load(out)).getPage(0);
  const annot = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)!.lookup(0, PDFDict);
  const ap = annot.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const content = apText(ap);
  expect(content).toMatch(/^.*10 10 m .* c .* 130 70 c S/);
  expect(content).not.toMatch(/ l S/);
});

test("fill, dashes and opacity reach the appearance and the annotation", async () => {
  const box: Mark = { ...base, id: "r", kind: "rect", a: [100, 100], b: [200, 150], width: 2, fill: 0.25, dash: true, opacity: 0.6 };
  const out = await writeMarks(await blank(), [box], fonts, { flatten: false });
  const page = (await PDFDocument.load(out)).getPage(0);
  const annot = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)!.lookup(0, PDFDict);
  const ap = annot.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const content = apText(ap);
  expect(content).toMatch(/^q \/GSF gs .* re f Q \/GS0 gs \[6 4\] 0 d .* re S$/);
  const s = annot.toString();
  expect(s).toMatch(/\/IC \[/);
  expect(s).toMatch(/\/CA 0.6/);
  expect(s).toMatch(/\/S \/D/);
  const gs = String(ap.dict.lookup(PDFName.of("Resources"), PDFDict));
  expect(gs).toMatch(/\/GSF <<\s*\/ca 0.15\s*>>/);
});

test("a box made from the page's text paints over the original lines in the paper's colour", async () => {
  const m = { ...text("نص جديد"), lh: 1.2, cover: [{ x: 48, y: 730, w: 300, h: 22 }], paper: [1, 0.98, 0.9] as [number, number, number] };
  const out = await PDFDocument.load(await writeMarks(await blank(), [m], fonts, { flatten: false }));
  const streams = out.getPage(0).node.Contents();
  const raw = (streams instanceof PDFArray ? streams.asArray() : [streams]).map((r) => out.context.lookup(r));
  const src = raw.map((s) => (s instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(s).decode()) : "")).join("\n");
  expect(src).toMatch(/1 0\.98 0\.9 rg/);
  expect(src).toMatch(/1 0 0 1 48 730 cm[\s\S]*300 22 l[\s\S]*\bf\b/);
});

test("a justified box fills every line but the last to the box width", async () => {
  const words = "الكتاب صديق لا يمل يفتح لك أبوابه كلما عدت إليه ويعطيك من علمه بلا حساب";
  const out = await writeMarks(await blank(), [{ ...text(words, 160), align: "justify" }], fonts, { flatten: false });
  const l = await pageLayout(await openPdf(out), 0);
  const lines = l.text.split("\n");
  expect(lines.length).toBeGreaterThan(2);
  expect(lines.join(" ")).toBe(words);
  // Each line's span: all but the last reach both edges of the box (50 .. 210).
  let k = 0;
  const spans = lines.map((ln) => {
    const bs = l.boxes.slice(k, k + ln.length).filter((b) => b.w > 0);
    k += ln.length + 1;
    return [Math.min(...bs.map((b) => b.x)), Math.max(...bs.map((b) => b.x + b.w))];
  });
  for (const [a, b] of spans.slice(0, -1)) {
    expect(a).toBeCloseTo(50, 0);
    expect(b).toBeCloseTo(210, 0);
  }
});

test("a box made from the page's text takes the old words off the page", async () => {
  const pdf = await PDFDocument.create();
  const helv = await pdf.embedFont("Helvetica");
  const p = pdf.addPage([600, 800]);
  p.drawText("Old words here", { x: 50, y: 700, size: 16, font: helv });
  p.drawText("Untouched line", { x: 50, y: 600, size: 16, font: helv });
  const m = { ...text("New words"), at: [50, 716] as [number, number], cover: [{ x: 48, y: 695, w: 200, h: 22 }] };
  const out = await writeMarks(await pdf.save(), [m], fonts, { flatten: false });
  expect(await pageText(await openPdf(out), 0)).toBe("New words\nUntouched line");
});

test("a chosen direction holds: an Arabic line set left to right starts at the left", async () => {
  const m = { ...text("كلمة قصيرة", 400), dir: "ltr" as const };
  const l = await pageLayout(await openPdf(await writeMarks(await blank(), [m], fonts, { flatten: false })), 0);
  expect(Math.min(...l.boxes.filter((b) => b.w > 0).map((b) => b.x))).toBeCloseTo(50, 0);
  const r = await pageLayout(await openPdf(await writeMarks(await blank(), [text("كلمة قصيرة", 400)], fonts, { flatten: false })), 0);
  expect(Math.max(...r.boxes.map((b) => b.x + b.w))).toBeCloseTo(450, 0);
});

test("an image under the page's words is drawn before the page's content", async () => {
  const img = { ...all[all.length - 1], behind: true } as Mark;
  const out = await writeMarks(await blank(), [img], fonts, { flatten: false });
  expect(await subtypes(out)).toEqual([]);
  const page = (await PDFDocument.load(out)).getPage(0);
  const first = page.node.lookup(PDFName.of("Contents"), PDFArray).lookup(0) as PDFRawStream;
  expect(new TextDecoder().decode(decodePDFRawStream(first).decode())).toMatch(/^q \/Fm[\w-]+ Do Q$/);
});

test("a mark with a text box drawn over it goes into the page, so the box stays on top", async () => {
  const img: Mark = { id: "img", page: 0, kind: "image", box: { x: 40, y: 700, w: 200, h: 80 }, bytes: fx("office/sample.png"), fmt: "png" };
  expect(await subtypes(await writeMarks(await blank(), [img, text("فوق الصورة")], fonts, { flatten: false }))).toEqual([]);
  expect(await subtypes(await writeMarks(await blank(), [text("تحت الصورة"), img], fonts, { flatten: false }))).toEqual(["Stamp"]);
});

test("a thin or thick text markup keeps its size in the file and reads back with it", async () => {
  const { importAnnots } = await import("../../src/editor/annots");
  const thin: Mark = { ...base, id: "h", kind: "highlight", rects: [{ x: 50, y: 700, w: 100, h: 14 }], weight: 1.5 };
  const out = await writeMarks(await blank(), [thin], fonts, { flatten: false });
  const back = (await importAnnots(out)).marks;
  expect(back.map((m) => (m as { weight?: number }).weight)).toEqual([1.5]);
});

test("brackets in arabic are drawn mirrored and arabic-indic digits left to right", async () => {
  const out = await writeMarks(await blank(), [text("قال (مرحبا) لي"), { ...text("رقم ١٢٣ هنا"), at: [50, 700] }], fonts, { flatten: false });
  const doc = await openPdf(out);
  const items = ((await (await doc.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[]).filter((i) => i.str.trim());
  const xOf = (s: string) => items.find((i) => i.str === s)!.transform[4];
  // On the page, from the left: "لي", "(", "مرحبا", ")", "قال" — the opening bracket (right) faces left.
  expect(xOf("(")).toBeLessThan(xOf(")"));
  expect(items.some((i) => i.str.includes("١٢٣"))).toBe(true);
  expect(await pageText(doc, 0)).toBe("قال (مرحبا) لي\nرقم ١٢٣ هنا");
});

test("a note's icon stays upright and unzoomed like Acrobat's; appearances are compressed", async () => {
  const out = await writeMarks(await blank(90), all, fonts, { flatten: false });
  const page = (await PDFDocument.load(out)).getPage(0);
  const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)!;
  const dicts = annots.asArray().map((r) => page.doc.context.lookup(r) as PDFDict);
  const flags = (sub: string) => String(dicts.find((d) => String(d.get(PDFName.of("Subtype"))) === `/${sub}`)!.get(PDFName.of("F")));
  expect(flags("Text")).toBe("28");
  expect(flags("Ink")).toBe("4");
  const ap = dicts.find((d) => String(d.get(PDFName.of("Subtype"))) === "/Ink")!.lookup(PDFName.of("AP"), PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  expect(String(ap.dict.get(PDFName.of("Filter")))).toBe("/FlateDecode");
});
