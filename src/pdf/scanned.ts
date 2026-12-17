import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageText } from "../text/search";

/**
 * True when the first pages carry no text at all: a scan or photos of pages.
 * Search and copy find nothing there, so the reader says so up front instead of after a failed search.
 */
export async function looksScanned(doc: PDFDocumentProxy, pages = 3): Promise<boolean> {
  const n = Math.min(pages, doc.numPages);
  // The reader has just read these pages' text for their direction: pageText gives it back at once.
  for (let i = 0; i < n; i++) if ((await pageText(doc, i)).trim() !== "") return false;
  return n > 0;
}
