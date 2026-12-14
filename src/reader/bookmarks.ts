// The reader's own bookmarks: pages the user marked in a document, kept on this device.

export type Bookmark = { page: number; label: string };

/** The list with `page` marked (labelled `label`) or, when it already was, unmarked; in page order. */
export function toggleBookmark(list: Bookmark[], page: number, label: string): Bookmark[] {
  if (list.some((b) => b.page === page)) return list.filter((b) => b.page !== page);
  return [...list, { page, label }].sort((a, b) => a.page - b.page);
}

/** A bookmark's label: the start of the page's text, one line, at most `max` characters. */
export function bookmarkLabel(pageText: string, max = 60): string {
  const line = pageText.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
