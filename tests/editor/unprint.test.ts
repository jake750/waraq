import { PDFDocument, StandardFonts } from "pdf-lib";
import { readFileSync } from "node:fs";
import { openPdf } from "../../src/pdf/openPdf";
import { pageLayout, pageText } from "../../src/text/search";
import { removePageText, removeText, tokens, type Widths } from "../../src/editor/unprint";

const mono: Widths = { bytes: 1, width: () => 500 }; // every glyph half an em
const widths = () => mono;

test("tokens: strings with escapes and nesting, hex, names, numbers, arrays", () => {
  const t = [...tokens("/F1 12 Tf (a\\(b\\)c (d)) Tj <4142> Tj [(x) -250 (y)] TJ % note\n1.5 .5 -2 Td")];
  expect(t.map((k) => k.t)).toEqual(["name", "num", "op", "str", "op", "str", "op", "[", "str", "num", "str", "]", "op", "num", "num", "num", "op"]);
  const str = t[3] as { bytes: number[] };
  expect(String.fromCharCode(...str.bytes)).toBe("a(b)c (d)");
  expect((t[5] as { bytes: number[] }).bytes).toEqual([0x41, 0x42]);
});

test("inline images are skipped whole", () => {
  const t = [...tokens("BI /W 1 /H 1 ID \u0000Tj)(ÿ EI 1 0 0 1 0 0 cm")].map((k) => (k.t === "op" ? k.v : k.t));
  expect(t).toEqual(["op", "name", "num", "name", "num", "ID", "num", "num", "num", "num", "num", "num", "cm"].map((x, i) => (i === 0 ? "BI" : x)));
});

test("glyphs inside the area go, replaced by their width so the rest stays put", () => {
  // 10pt glyphs, 5pt wide each: "abcd" from x=100; the area covers b and c (x 105..115).
  const src = "BT /F1 10 Tf 100 700 Td (abcd) Tj ET";
  const out = removeText(src, [{ x: 104, y: 695, w: 12, h: 15 }], widths)!;
  expect(out).toBe("BT /F1 10 Tf 100 700 Td [<61> -1000 <64>] TJ ET");
});

test("nothing inside: null; a font without widths is left alone", () => {
  expect(removeText("BT /F1 10 Tf 100 700 Td (abcd) Tj ET", [{ x: 0, y: 0, w: 10, h: 10 }], widths)).toBeNull();
  expect(removeText("BT /F1 10 Tf 100 700 Td (abcd) Tj ET", [{ x: 90, y: 690, w: 100, h: 30 }], () => null)).toBeNull();
});

test("the text matrix, cm, q/Q, TJ spacing and T* are followed", () => {
  // Scaled by cm 2: glyphs at 200.., the second line (T*, TL 20) at y 1360 → area there only.
  const src = "q 2 0 0 2 0 0 cm BT /F1 10 Tf 20 TL 100 700 Td [(ab) 1000 (cd)] TJ T* (ef) Tj ET Q";
  const out = removeText(src, [{ x: 190, y: 1350, w: 100, h: 30 }], widths)!;
  expect(out).toContain("[(ab) 1000 (cd)] TJ");
  expect(out).toContain("[-1000] TJ");
});

test("a whole real paragraph leaves the file, the rest of the page stays where it was", async () => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([400, 400]);
  page.drawText("Keep this line", { x: 20, y: 350, size: 12, font });
  page.drawText("Remove this one", { x: 20, y: 300, size: 12, font });
  page.drawText("And this stays", { x: 20, y: 250, size: 12, font });
  const doc = await PDFDocument.load(await pdf.save());
  expect(removePageText(doc, doc.getPage(0), [{ x: 15, y: 295, w: 200, h: 16 }])).toBe(true);
  const out = await doc.save();
  expect(await pageText(await openPdf(out), 0)).toBe("Keep this line\nAnd this stays");
  const l = await pageLayout(await openPdf(out), 0);
  expect(l.boxes[0].x).toBeCloseTo(20, 1);
});

test("type0 (CID) fonts: two-byte codes and the W table", async () => {
  const pdf = await PDFDocument.create();
  const { default: fontkit } = await import("@pdf-lib/fontkit");
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(new Uint8Array(readFileSync("node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff")), { subset: true });
  const page = pdf.addPage([400, 400]);
  page.drawText("Alpha", { x: 20, y: 300, size: 12, font });
  page.drawText("Beta", { x: 20, y: 250, size: 12, font });
  const doc = await PDFDocument.load(await pdf.save());
  expect(removePageText(doc, doc.getPage(0), [{ x: 15, y: 295, w: 200, h: 16 }])).toBe(true);
  expect(await pageText(await openPdf(await doc.save()), 0)).toBe("Beta");
});
