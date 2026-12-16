import type { PDFDocumentProxy } from "pdfjs-dist";

/**
 * The printed name of a page when the file gives it one that differs from its number
 * (front matter "iv", an appendix "A-2"), else null.
 */
export function pageLabel(labels: readonly string[] | null | undefined, page: number): string | null {
  const l = labels?.[page - 1]?.trim();
  return l && l !== String(page) ? l : null;
}

/** The page whose printed name is `label` ("iv" → 4), for typing a label into the page box; null if none. */
export function pageFromLabel(labels: readonly string[] | null | undefined, label: string): number | null {
  const want = label.trim().toLowerCase();
  if (!labels || !want) return null;
  const i = labels.findIndex((l) => l.trim().toLowerCase() === want);
  return i >= 0 ? i + 1 : null;
}

/** The file's page labels, or null when it has none (most files) or they can't be read. */
export async function loadPageLabels(doc: PDFDocumentProxy): Promise<string[] | null> {
  const labels = await doc.getPageLabels().catch(() => null);
  // A list that only repeats the page numbers says nothing new.
  return labels && labels.some((_, i) => pageLabel(labels, i + 1)) ? labels : null;
}
