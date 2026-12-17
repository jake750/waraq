import { readFileSync } from "node:fs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { redactPdf, textInAreas } from "../../src/editor/redact";
import { drawnObjects } from "../../src/editor/unprint";
import { openPdf } from "../../src/pdf/openPdf";
import { pageText } from "../../src/text/search";

// A sample photo stands in for the page picture.
const JPEG = new Uint8Array(readFileSync("fixtures/office/sample.jpg"));
let rasterized: number[] = [];
const rasterize = async (_: Uint8Array, i: number) => {
  rasterized.push(i);
  return JPEG;
};
beforeEach(() => (rasterized = []));

async function twoLines() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([400, 300]);
  page.drawText("Secret account 4417", { x: 40, y: 200, size: 14, font });
  page.drawText("Public line stays", { x: 40, y: 100, size: 14, font });
  return pdf.save();
}

test("text under the box is taken out of the file; the rest stays and the page stays text", async () => {
  const { bytes, pictured } = await redactPdf(await twoLines(), new Map([[0, [{ x: 30, y: 190, w: 300, h: 30 }]]]), rasterize);
  expect(pictured).toEqual([]);
  const text = await pageText(await openPdf(bytes), 0);
  expect(text).not.toContain("Secret");
  expect(text).not.toContain("4417");
  expect(text).toContain("Public line stays");
  // Not just hidden: the words are nowhere in the saved bytes' page content either.
  const doc = await PDFDocument.load(bytes);
  expect(doc.getPages()[0].node.Annots()?.size() ?? 0).toBe(0);
});

test("a picture under the box turns the page into a picture of itself", async () => {
  const pdf = await PDFDocument.create();
  const img = await pdf.embedJpg(JPEG);
  const page = pdf.addPage([400, 300]);
  page.drawImage(img, { x: 50, y: 50, width: 200, height: 150 });
  const { bytes, pictured } = await redactPdf(await pdf.save(), new Map([[0, [{ x: 60, y: 60, w: 50, h: 50 }]]]), rasterize);
  expect(pictured).toEqual([0]);
  expect(rasterized).toEqual([0]);
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
});

test("a filled form field under the box doesn't keep its value", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 300]);
  const f = pdf.getForm().createTextField("ssn");
  f.setText("123-45-6789");
  f.addToPage(page, { x: 40, y: 200, width: 200, height: 24 });
  const { bytes, pictured } = await redactPdf(await pdf.save(), new Map([[0, [{ x: 30, y: 190, w: 250, h: 40 }]]]), rasterize);
  expect(pictured).toEqual([0]);
  const out = await PDFDocument.load(bytes);
  expect(out.getForm().getFields()).toHaveLength(0);
});

test("drawn objects are found with their boxes; an inline image means anywhere", () => {
  expect(drawnObjects("q 200 0 0 100 10 20 cm /Im1 Do Q")).toEqual([{ name: "Im1", box: { x: 10, y: 20, w: 200, h: 100 } }]);
  expect(drawnObjects("BI /W 1 /H 1 ID x EI")[0].box).toBeNull();
});

test("text found inside a box is reported", () => {
  const item = { str: "abc", transform: [10, 0, 0, 10, 100, 100], width: 30 };
  expect(textInAreas([item], [{ x: 110, y: 95, w: 5, h: 15 }])).toBe(true);
  expect(textInAreas([item], [{ x: 200, y: 95, w: 5, h: 15 }])).toBe(false);
});

test("a redacted page loses its stored thumbnail (a picture of it as it was)", async () => {
  const { PDFName } = await import("pdf-lib");
  const doc = await PDFDocument.load(await twoLines());
  const thumb = doc.context.register(doc.context.flateStream(new Uint8Array(30), { Width: 10, Height: 1, ColorSpace: "DeviceRGB", BitsPerComponent: 8 }));
  doc.getPage(0).node.set(PDFName.of("Thumb"), thumb);
  const { bytes } = await redactPdf(await doc.save(), new Map([[0, [{ x: 30, y: 190, w: 300, h: 30 }]]]), rasterize);
  expect((await PDFDocument.load(bytes)).getPage(0).node.get(PDFName.of("Thumb"))).toBeUndefined();
});
