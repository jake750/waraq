import JSZip from "jszip";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { cellValue, colName, sheetName, sheetOf, toCsv, toXlsx } from "../../src/convert/toSheet";
import { pdfLines } from "../../src/convert/fromPdf";
import { openPdf } from "../../src/pdf/openPdf";

async function tablePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText("Quarterly report for the shop", { x: 50, y: 780, size: 14, font });
  const rows = [["Item", "Qty", "Price"], ["Paper", "12", "1,250.50"], ["Ink", "3", "40"]];
  rows.forEach((r, i) => r.forEach((c, j) => page.drawText(c, { x: 50 + j * 150, y: 720 - i * 24, size: 12, font })));
  return doc.save();
}

test("cell values: numbers, percents, Arabic digits; codes stay text", () => {
  expect(cellValue("1,250.50")).toBe(1250.5);
  expect(cellValue("١٢٥")).toBe(125);
  expect(cellValue("12%")).toBe(0.12);
  expect(cellValue("-3")).toBe(-3);
  expect(cellValue("0551")).toBe("0551");
  expect(cellValue("12 kg")).toBe("12 kg");
});

test("column and sheet names", () => {
  expect([colName(0), colName(25), colName(26), colName(27)]).toEqual(["A", "Z", "AA", "AB"]);
  expect(sheetName("a/b:c [d]")).toBe("a b c  d");
  expect(sheetName("x".repeat(40))).toHaveLength(31);
});

test("a PDF table becomes rows of cells; other text one cell a paragraph", async () => {
  const doc = await openPdf(await tablePdf());
  const { pages, body } = await pdfLines(doc);
  const s = sheetOf(pages, body);
  expect(s.rows).toEqual([["Quarterly report for the shop"], ["Item", "Qty", "Price"], ["Paper", 12, 1250.5], ["Ink", 3, 40]]);
  expect(s.rtl).toBe(false);
});

test("CSV quotes what needs it and starts with a BOM", () => {
  expect(toCsv({ rows: [["a,b", 'say "hi"', 3]], rtl: false })).toBe('﻿"a,b","say ""hi""",3\r\n');
});

test("XLSX: a workbook with inline strings, numbers and a right-to-left view", async () => {
  const bytes = await toXlsx({ rows: [["البند", "العدد"], ["ورق", 12]], rtl: true }, "تقرير");
  const zip = await JSZip.loadAsync(bytes);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  expect(sheet).toContain('rightToLeft="1"');
  expect(sheet).toContain('<c r="B2"><v>12</v></c>');
  expect(sheet).toContain("<t xml:space=\"preserve\">البند</t>");
  expect(await zip.file("xl/workbook.xml")!.async("string")).toContain('name="تقرير"');
  expect(zip.file("[Content_Types].xml")).toBeTruthy();
});
