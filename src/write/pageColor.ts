// A coloured page: a rectangle laid under everything on every page of a finished PDF.
import { PDFArray, PDFName } from "pdf-lib";
import { loadPdf } from "../tools/pages";

export async function colorPages(bytes: Uint8Array, color: string): Promise<Uint8Array> {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return bytes;
  const rgb = m.slice(1).map((h) => (parseInt(h, 16) / 255).toFixed(3)).join(" ");
  const doc = await loadPdf(bytes);
  for (const page of doc.getPages()) {
    const { x, y, width, height } = page.getMediaBox();
    const under = doc.context.register(doc.context.stream(`q ${rgb} rg ${x} ${y} ${width} ${height} re f Q`));
    const raw = page.node.get(PDFName.of("Contents"));
    const now = raw && doc.context.lookup(raw);
    const all = now instanceof PDFArray ? now.asArray() : raw ? [raw] : [];
    page.node.set(PDFName.of("Contents"), doc.context.obj([under, ...all]));
  }
  return doc.save();
}
