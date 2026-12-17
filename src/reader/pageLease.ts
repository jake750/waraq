import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

export type PageLease = { page: PDFPageProxy; release(): void };

/** How long a page nobody holds keeps its parsed content, so a zoom or a scroll back can reuse it. */
export const CLEANUP_AFTER_MS = 4000;

type Hold = { count: number; timer?: ReturnType<typeof setTimeout> };
const holds = new WeakMap<PDFDocumentProxy, Map<number, Hold>>();

/**
 * A page borrowed for rendering. Leases are counted per page: once the last one is released,
 * pdf.js drops the page's decoded images and operator lists a little later (CLEANUP_AFTER_MS);
 * without that every visited page stays in memory until close. Cleaning up at once would make
 * every zoom re-render (which takes a new lease, then drops the old one) parse the page again.
 */
export async function leasePage(doc: PDFDocumentProxy, pageNumber: number): Promise<PageLease> {
  let pages = holds.get(doc);
  if (!pages) holds.set(doc, (pages = new Map()));
  let hold = pages.get(pageNumber);
  if (!hold) pages.set(pageNumber, (hold = { count: 0 }));
  hold.count++;
  clearTimeout(hold.timer);
  hold.timer = undefined;
  const h = hold;
  const map = pages;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (--h.count > 0) return;
    h.timer = setTimeout(() => {
      if (h.count > 0) return;
      map.delete(pageNumber);
      doc.getPage(pageNumber).then((pg) => pg.cleanup(), () => {});
    }, CLEANUP_AFTER_MS);
  };
  try {
    return { page: await doc.getPage(pageNumber), release };
  } catch (e) {
    release();
    throw e;
  }
}

/** True while someone (a page on screen, a thumbnail) holds a lease on the page. */
export function isLeased(doc: PDFDocumentProxy, pageNumber: number): boolean {
  return (holds.get(doc)?.get(pageNumber)?.count ?? 0) > 0;
}

/**
 * Frees what pdf.js keeps for a page that a walk over the document (search, comments, printing,
 * the scan check) just visited, unless a lease holds it: a page on screen keeps its parsed content,
 * so its next zoom doesn't parse it again. Without this every visited page stays in memory until close.
 */
export function cleanupIfIdle(doc: PDFDocumentProxy, page: { cleanup(): unknown }, pageNumber: number): void {
  if (!isLeased(doc, pageNumber)) page.cleanup();
}
