// Searching inside every recent file, not only the open one. Each file's text is read once per
// session (pdf.js, page by page) and kept, so a second search is quick. Results come in file by
// file, so the first ones show while the rest are still being read.

import { findMatches, snippet } from "../text/search";
import type { RecentItem } from "./recent";

export type FileHit = { item: RecentItem; page: number /* 1-based */; snippet: [string, string, string]; count: number };
/** A file's pages as text, or null when it can't be read (gone, protected, not a PDF). */
export type TextOf = (item: RecentItem) => Promise<string[] | null>;

/**
 * Searches `items` in order; `onHit` gets each file with a match (its first one and how many).
 * The next file is read while this one is searched (`ahead` files at most): each file opens in a
 * pdf.js worker of its own, so two read at once on separate cores. `textOf` should cache (cachedText).
 */
export async function searchFiles(items: RecentItem[], query: string, textOf: TextOf, onHit: (hit: FileHit) => void, signal?: AbortSignal, ahead = 1): Promise<{ searched: number; failed: number }> {
  let searched = 0;
  let failed = 0;
  const readable = items.filter((i) => !i.locked);
  const started = new Map<RecentItem, Promise<string[] | null>>();
  const read = (item: RecentItem) => {
    let p = started.get(item);
    if (!p) started.set(item, (p = textOf(item).catch(() => null)));
    return p;
  };
  for (const item of items) {
    if (signal?.aborted) break;
    if (item.locked) {
      failed++;
      continue;
    }
    const now = read(item);
    const at = readable.indexOf(item);
    for (const next of readable.slice(at + 1, at + 1 + ahead)) void read(next);
    const pages = await now;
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

/** How long the remembered texts are kept after the last search (they can be megabytes). */
export const TEXT_CACHE_IDLE_MS = 5 * 60_000;

/**
 * Remembers each file's text, keyed by the file and when it was last opened, while searches go on:
 * after `idleMs` without one, it all goes, so an idle app does not hold up to `max` books of text.
 */
export function cachedText(read: TextOf, max = 20, idleMs = TEXT_CACHE_IDLE_MS): TextOf {
  const cache = new Map<string, Promise<string[] | null>>();
  let idle: ReturnType<typeof setTimeout> | undefined;
  return (item) => {
    clearTimeout(idle);
    idle = setTimeout(() => cache.clear(), idleMs);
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
