// A copy of a PDF without its comments (notes, highlights, drawings, stamps, attachments and their
// pop-ups), for printing a clean copy. Links and form fields stay: they are part of the page.
import { PDFArray, PDFDict, PDFDocument, PDFName } from "pdf-lib";

export const COMMENT_SUBTYPES = new Set([
  "Text", "FreeText", "Highlight", "Underline", "StrikeOut", "Squiggly", "Caret", "Ink", "Square", "Circle",
  "Line", "Polygon", "PolyLine", "Stamp", "FileAttachment", "Sound", "Popup", "Redact",
]);

/** `bytes` without comment annotations; the same bytes when there were none. */
export async function stripComments(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  let removed = 0;
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) continue;
    const keep = annots.asArray().filter((ref) => {
      const a = doc.context.lookupMaybe(ref, PDFDict);
      const sub = a?.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText();
      return !(sub && COMMENT_SUBTYPES.has(sub));
    });
    if (keep.length === annots.size()) continue;
    removed += annots.size() - keep.length;
    page.node.set(PDFName.of("Annots"), doc.context.obj(keep));
  }
  return removed ? doc.save({ useObjectStreams: false }) : bytes;
}
