import { readFileSync } from "node:fs";
import { PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { ocrMarks } from "../../src/ocr/layer";
import { writeMarks } from "../../src/editor/write";
import { openPdf } from "../../src/pdf/openPdf";
import { pageText } from "../../src/text/search";

const box = { x: 0, y: 0, width: 600, height: 800 };
const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));

test("an Arabic line starts at its right edge, an English one at its left, at the line's height", () => {
  // Rendered at 2×: pixels are halved.
  const [ar, en] = ocrMarks(0, box, 0, 2, [
    { text: "الفصل الأول", x0: 600, y0: 100, x1: 1000, y1: 140 },
    { text: "Chapter one", x0: 100, y0: 200, x1: 400, y1: 240 },
  ]) as Extract<ReturnType<typeof ocrMarks>[number], { kind: "text" }>[];
  expect(ar.dir).toBe("rtl");
  expect(ar.at[0] + ar.width).toBeCloseTo(500);
  expect(en.at[0]).toBeCloseTo(50);
  expect(ar.size).toBeCloseTo(20 * 0.72);
  expect(ar.at[1]).toBeLessThan(800 - 50);
  expect(ar.at[1]).toBeGreaterThan(800 - 70);
  expect(ar.invisible && en.invisible).toBe(true);
});

test("the found text is searchable in the saved file, but draws nothing", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  const marks = ocrMarks(0, box, 0, 1, [{ text: "إيصال رقم 4417", x0: 100, y0: 100, x1: 400, y1: 130 }]);
  const out = await writeMarks(await pdf.save(), marks, { arabic: woff("arabic"), latin: woff("latin") }, { flatten: true });
  const doc = await openPdf(out);
  expect(await pageText(doc, 0)).toContain("إيصال رقم 4417");
  // Drawn with no paint: the page's graphics states hold a fill opacity of 0 for it.
  const page = (await PDFDocument.load(out)).getPages()[0];
  const gs = page.node.Resources()!.lookup(PDFName.of("ExtGState"), PDFDict);
  const cas = gs.keys().map((k) => gs.lookup(k, PDFDict).get(PDFName.of("ca"))?.toString());
  expect(cas).toContain("0");
});
