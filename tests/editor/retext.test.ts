import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { openPdf } from "../../src/pdf/openPdf";
import { fontNameIn } from "../../src/editor/retext";

async function twoFonts() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  page.drawText("Body text in Helvetica", { x: 40, y: 300, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
  page.drawText("Courier line", { x: 40, y: 100, size: 12, font: await pdf.embedFont(StandardFonts.Courier) });
  return openPdf(await pdf.save());
}

describe("fontNameIn", () => {
  // (Which font wins needs pdf.js's font data, which the browser build loads; node has none.)
  it("never throws, even for a page it can't read", async () => {
    const broken = { getTextContent: () => Promise.reject(new Error("gone")) } as unknown as Parameters<typeof fontNameIn>[0];
    expect(await fontNameIn(broken, { x: 0, y: 0, w: 10, h: 10 })).toBe("");
  });
  it("gives an empty name for an area without text", async () => {
    const page = await (await twoFonts()).getPage(1);
    expect(await fontNameIn(page, { x: 300, y: 0, w: 10, h: 10 })).toBe("");
  });
});
