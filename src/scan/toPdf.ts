// Scanned pages as one PDF: each on A4 (or the page's own shape when it is far from A4's).
import { PDFDocument } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];
export async function scanPdf(pages: { jpeg: Uint8Array; w: number; h: number }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const p of pages) {
    const img = await doc.embedJpg(p.jpeg);
    const wide = p.w > p.h;
    const [pw, ph] = wide ? [A4[1], A4[0]] : A4;
    const ratio = p.w / p.h / (pw / ph);
    // Within a few percent of A4: the sheet was A4, so it fills the page. A receipt keeps its shape.
    const size: [number, number] = ratio > 0.9 && ratio < 1.11 ? [pw, ph] : wide ? [pw, (pw * p.h) / p.w] : [(ph * p.w) / p.h, ph];
    doc.addPage(size).drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
  }
  return doc.save();
}
