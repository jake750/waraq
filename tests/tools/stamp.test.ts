import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { labelRanges, numberPages, pageLabel, sanitizePdf, stripMetadata, toRoman } from "../../src/tools/stamp";
import { openPdf } from "../../src/pdf/openPdf";
import { pageText } from "../../src/text/search";

async function blank(pages: number, meta = false): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i++) pdf.addPage([400, 600]);
  if (meta) {
    pdf.setTitle("Secret plan");
    pdf.setAuthor("Someone");
    pdf.setKeywords(["x"]);
  }
  return pdf.save();
}

test("labels: plain, n of total, skipping the cover", () => {
  const o = { pos: "center" as const, start: 1, skipFirst: false, format: "n" as const };
  expect([0, 1, 2].map((i) => pageLabel(i, 3, o))).toEqual(["1", "2", "3"]);
  expect(pageLabel(1, 3, { ...o, format: "n-of" })).toBe("2 / 3");
  expect([0, 1, 2].map((i) => pageLabel(i, 3, { ...o, skipFirst: true }))).toEqual([null, "1", "2"]);
  expect(pageLabel(0, 3, { ...o, start: 5 })).toBe("5");
});

test("page numbers end up as text on each page", async () => {
  const out = await numberPages(await blank(3), { pos: "outer", start: 1, skipFirst: false, format: "n-of" });
  const doc = await openPdf(out);
  expect(doc.numPages).toBe(3);
  // pageText may order the runs either way round; what matters is both numbers are on the page.
  for (let p = 0; p < 3; p++) expect((await pageText(doc, p)).match(/\d+/g)?.sort()).toEqual([String(p + 1), "3"].sort());
});

test("metadata is removed and pages are kept", async () => {
  const out = await stripMetadata(await blank(2, true));
  const doc = await PDFDocument.load(out, { updateMetadata: false });
  expect(doc.getPageCount()).toBe(2);
  expect(doc.getTitle()).toBeUndefined();
  expect(doc.getAuthor()).toBeUndefined();
  expect(doc.getKeywords()).toBeUndefined();
  expect(doc.getProducer()).toBeUndefined();
});

test("front pages in Roman numerals, Bates numbers, and matching page labels", async () => {
  const o = { pos: "center" as const, start: 1, skipFirst: false, format: "n" as const };
  expect([1, 4, 9, 14, 40].map(toRoman)).toEqual(["i", "iv", "ix", "xiv", "xl"]);
  expect([0, 1, 2, 3].map((i) => pageLabel(i, 4, { ...o, roman: 2 }))).toEqual(["i", "ii", "1", "2"]);
  expect(pageLabel(0, 4, { ...o, prefix: "ABC-", digits: 6, start: 120 })).toBe("ABC-000120");
  expect(pageLabel(0, 1, { ...o, prefix: "قضية X" })).toBe(" X1");
  expect(labelRanges(5, { ...o, skipFirst: true, roman: 2 })).toEqual([
    [0, {}],
    [1, { S: "r" }],
    [3, { S: "D" }],
  ]);
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 4; i++) pdf.addPage([300, 400]);
  const doc = await openPdf(await numberPages(await pdf.save(), { ...o, roman: 2 }));
  expect(await doc.getPageLabels()).toEqual(["i", "ii", "1", "2"]);
});

test("sanitizing removes scripts, attached files and automatic actions, and keeps web links", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([300, 400]);
  page.drawText("Hello", { x: 20, y: 20 });
  const ctx = pdf.context;
  pdf.catalog.set(PDFName.of("OpenAction"), ctx.obj({ S: "JavaScript", JS: PDFString.of("app.alert(1)") }));
  await pdf.attach(new Uint8Array([1, 2, 3]), "x.bin", { mimeType: "application/octet-stream" });
  const web = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 10, 10], A: { S: "URI", URI: PDFString.of("https://example.org") } }));
  const js = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 20, 10, 30], A: { S: "JavaScript", JS: PDFString.of("x()") } }));
  page.node.set(PDFName.of("Annots"), ctx.obj([web, js]));
  const { bytes, removed } = await sanitizePdf(await pdf.save());
  expect(removed).toMatchObject({ scripts: 1, files: 1, actions: 1, comments: 0, links: 0 });
  const back = await PDFDocument.load(bytes);
  expect(back.catalog.has(PDFName.of("OpenAction"))).toBe(false);
  const names = back.catalog.lookup(PDFName.of("Names"));
  expect(names instanceof PDFDict && names.has(PDFName.of("EmbeddedFiles"))).toBe(false);
  const annots = back.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray;
  expect(annots.size()).toBe(2);
  expect((annots.lookup(0) as PDFDict).has(PDFName.of("A"))).toBe(true);
  expect((annots.lookup(1) as PDFDict).has(PDFName.of("A"))).toBe(false);
  expect((await pageText(await openPdf(bytes), 0)).trim()).toBe("Hello");
});

test("the numbers preview shows the first labels", async () => {
  const { numbersPreview } = await import("../../src/tools/stamp");
  expect(numbersPreview(12, { start: 1, pos: "center", skipFirst: true, format: "n-of" })).toBe("— · 1 / 11 · 2 / 11 …");
  expect(numbersPreview(2, { start: 5, pos: "center", skipFirst: false, format: "n", prefix: "A-", digits: 3 })).toBe("A-005 · A-006");
});

const numberItem = async (bytes: Uint8Array) => {
  const doc = await openPdf(bytes);
  const items = (await (await doc.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[];
  return items.find((i) => i.str.trim() === "1")!.transform;
};

test("on a turned page the number sits at the bottom of the page as shown, upright", async () => {
  const { degrees } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.addPage([400, 600]).setRotation(degrees(90));
  const [a, b, , , x, y] = await numberItem(await numberPages(await pdf.save(), { pos: "center", start: 1, skipFirst: false, format: "n" }));
  // /Rotate 90: the shown page is 600 wide, its bottom edge is x = 400 in the page's own space.
  expect(Math.abs(a)).toBeLessThan(0.01);
  expect(b).toBeGreaterThan(0);
  expect(x).toBeGreaterThan(360);
  expect(Math.abs(y - 300)).toBeLessThan(10);
});

test("a page that leaves its drawing scaled doesn't move the number", async () => {
  const { concatTransformationMatrix } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.addPage([400, 600]).pushOperators(concatTransformationMatrix(2, 0, 0, 2, 0, 0));
  const [a, , , , x, y] = await numberItem(await numberPages(await pdf.save(), { pos: "center", start: 1, skipFirst: false, format: "n" }));
  expect(a).toBeCloseTo(10);
  expect(Math.abs(x - 197)).toBeLessThan(6);
  expect(y).toBeLessThan(40);
});

test("more number styles, and numbers only on the chosen pages, at the top", async () => {
  const o = { pos: "center" as const, start: 1, skipFirst: false, format: "page" as const };
  expect(pageLabel(1, 3, o)).toBe("Page 2");
  expect(pageLabel(0, 3, { ...o, format: "dash" })).toBe("- 1 -");
  const out = await numberPages(await blank(3), { ...o, format: "n", only: [1], edge: "top", size: 14 });
  const doc = await openPdf(out);
  expect((await pageText(doc, 0)).trim()).toBe("");
  expect((await pageText(doc, 1)).trim()).toBe("2");
  expect((await pageText(doc, 2)).trim()).toBe("");
  // At the top: the number's baseline is in the upper part of the 600pt page.
  const items = (await (await doc.getPage(2)).getTextContent()).items as { str: string; transform: number[] }[];
  expect(items.find((x) => x.str === "2")?.transform[5]).toBeGreaterThan(500);
});
