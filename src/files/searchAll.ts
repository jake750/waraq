// Searching inside every recent file, not only the open one. Each file's text is read once per
// session (pdf.js, page by page) and kept, so a second search is quick. Results come in file by
// file, so the first ones show while the rest are still being read.

import { findMatches, snippet } from "../text/search";
import type { RecentItem } from "./recent";

export type FileHit = { item: RecentItem; page: number /* 1-based */; snippet: [string, string, string]; count: number };
/** A file's pages as text, or null when it can't be read (gone, protected, not a PDF). */
export type TextOf = (item: RecentItem) => Promise<string[] | null>;

/** Searches `items` in order; `onHit` gets each file with a match (its first one and how many). */
export async function searchFiles(items: RecentItem[], query: string, textOf: TextOf, onHit: (hit: FileHit) => void, signal?: AbortSignal): Promise<{ searched: number; failed: number }> {
  let searched = 0;
  let failed = 0;
  for (const item of items) {
    if (signal?.aborted) break;
    if (item.locked) {
      failed++;
      continue;
    }
    const pages = await textOf(item).catch(() => null);
    if (signal?.aborted) break;
    if (!pages) {
      failed++;
      continue;
    }
    searched++;
    const found = findMatches(pages, query, { loose: true, caseSensitive: false });
    if (found.length) onHit({ item, page: found[0].page + 1, snippet: snippet(pages[found[0].page], found[0]), count: found.length });
  }
  return { searched, failed };
}

/** Remembers each file's text for this session, keyed by the file and when it was last opened. */
export function cachedText(read: TextOf, max = 20): TextOf {
  const cache = new Map<string, Promise<string[] | null>>();
  return (item) => {
    const key = `${item.key}|${item.openedAt}`;
    let got = cache.get(key);
    if (!got) {
      got = read(item);
      cache.set(key, got);
      if (cache.size > max) cache.delete(cache.keys().next().value!);
    }
    return got;
  };
}
