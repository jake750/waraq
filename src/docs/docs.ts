// Documents as data: what the list shows, sorting and filtering, and the text tools. Pure.

import { matchWords } from "../text/fold";
import { countText, plainOf, type Rich } from "../write/engine";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";
import { cleanStyles } from "../write/styles";
import type { Version } from "../write/versions";

export type DocMeta = {
  id: string;
  title: string;
  /** Its words, for searching (the first SEARCH_MAX characters). */
  text: string;
  words: number;
  created: number;
  updated: number;
  opened: number;
  starred?: boolean;
  trashed?: number;
  folder?: string | null;
  /** The top of the first page, as clean HTML, drawn small on its card. */
  preview: string;
  color: string | null;
};
export type Comment = { id: string; quote: string; text: string; at: number; done?: boolean };
export type DocBody = { doc: Rich; setup: PageSetup; comments: Comment[]; versions?: Version[]; /** Where the cursor was. */ at?: number; goal?: number };

export const SEARCH_MAX = 60_000;
export const TRASH_DAYS = 30;

export const blankDoc = (id: string, now: number): DocMeta => ({ id, title: "", text: "", words: 0, created: now, updated: now, opened: now, preview: "", color: null });

export function docDigest(doc: Rich): Pick<DocMeta, "text" | "words"> {
  const text = plainOf(doc);
  return { text: text.slice(0, SEARCH_MAX), words: countText(text).words };
}

/** A stored setup, with every missing or odd value replaced by the usual one. */
export function cleanSetup(s: Partial<PageSetup> | undefined): PageSetup {
  const d = DEFAULT_SETUP;
  if (!s) return d;
  const mm = (v: unknown, i: number) => (typeof v === "number" && v >= 0 && v <= 80 ? v : d.margins[i]);
  return {
    ...d,
    ...s,
    size: (["A4", "Letter", "A5", "Legal"] as const).includes(s.size!) ? s.size! : d.size,
    margins: [0, 1, 2, 3].map((i) => mm(s.margins?.[i], i)) as PageSetup["margins"],
    columns: s.columns === 2 || s.columns === 3 ? s.columns : 1,
    color: /^#[0-9a-f]{6}$/i.test(s.color ?? "") ? s.color! : null,
    sizePt: s.sizePt! >= 6 && s.sizePt! <= 40 ? s.sizePt! : d.sizePt,
    lineHeight: s.lineHeight! >= 1 && s.lineHeight! <= 4 ? s.lineHeight! : d.lineHeight,
    ...(s.styles ? { styles: cleanStyles(s.styles) } : {}),
  };
}

export type DocSort = "opened" | "updated" | "created" | "title";
export type DocFilter = { query: string; starred: boolean; trash: boolean; folder: string | null };
export const NO_DOC_FILTER: DocFilter = { query: "", starred: false, trash: false, folder: null };

export function listDocs(docs: DocMeta[], f: DocFilter, by: DocSort): DocMeta[] {
  return docs
    .filter((d) => !!d.trashed === f.trash && (!f.starred || d.starred) && (!f.folder || d.folder === f.folder) && (!f.query.trim() || matchWords(f.query, d.title, d.text)))
    .sort((a, b) => (by === "title" ? a.title.localeCompare(b.title, "ar", { numeric: true }) : b[by] - a[by]));
}

/** Minutes to read: Arabic and English readers do about 200 words a minute. */
export const readMinutes = (words: number) => Math.max(1, Math.round(words / 200));

// ---- text tools ----

const HINDI = "٠١٢٣٤٥٦٧٨٩";
export type TextFix = "toHindi" | "toArabic" | "tashkeel" | "spaces" | "upper" | "lower" | "title";
/** One run of text changed by a tool; everything around it (bold, links) stays. */
export function fixText(s: string, fix: TextFix): string {
  switch (fix) {
    case "toHindi":
      return s.replace(/\d/g, (d) => HINDI[Number(d)]);
    case "toArabic":
      return s.replace(/[٠-٩]/g, (d) => String(HINDI.indexOf(d))).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
    case "tashkeel":
      return s.replace(/[\u064B-\u0652\u0670\u0640]/g, "");
    case "spaces":
      return s.replace(/[ \t\u00a0]{2,}/g, " ").replace(/ +([،؛,;:.!؟?](?!\S*\/))/g, "$1");
    case "upper":
      return s.toUpperCase();
    case "lower":
      return s.toLowerCase();
    case "title":
      return s.replace(/(^|[\s\-–—("«])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  }
}

export type Swap = { from: string; to: string };
export const SWAPS: Swap[] = [
  { from: "...", to: "…" },
  { from: "--", to: "–" },
  { from: "->", to: "→" },
  { from: "(c)", to: "©" },
  { from: "(r)", to: "®" },
  { from: "(tm)", to: "™" },
  { from: "1/2", to: "½" },
  { from: "+-", to: "±" },
];
/**
 * What typing a space (or a closing mark) after `before` turns into: the longest short form that
 * ends there and starts a word, unless it is all symbols.
 */
export function swapAt(before: string, swaps: Swap[]): Swap | null {
  let best: Swap | null = null;
  for (const s of swaps) {
    if (!s.from || !before.endsWith(s.from) || (best && best.from.length >= s.from.length)) continue;
    const prev = before[before.length - s.from.length - 1];
    if (/^[\p{L}\p{N}]/u.test(s.from) && prev && /[\p{L}\p{N}/]/u.test(prev)) continue;
    best = s;
  }
  return best;
}
/** « after a space or at the start, » after a word: what " types inside Arabic. */
export const arabicQuote = (before: string): string => (/(^|[\s([{«])$/.test(before) ? "«" : "»");

// ---- pages ----

export const PX_MM = 96 / 25.4;
export type Block = { h: number; mt: number; mb: number; /** A page break: what follows starts a new page. */ breaks?: boolean };
export type Gap = { /** Index of the block the next page starts with. */ before: number; /** Empty space left on the page that ends. */ rest: number; page: number };

/** Where pages end between blocks, and the room left on each. A block taller than a page runs on. */
export function paginate(blocks: Block[], pageH: number): { gaps: Gap[]; pages: number; rest: number } {
  const gaps: Gap[] = [];
  let y = 0;
  let mb = 0;
  let page = 1;
  let fresh = true;
  blocks.forEach((b, i) => {
    const top = fresh ? 0 : Math.max(mb, b.mt);
    const forced = i > 0 && blocks[i - 1].breaks;
    if (!fresh && (forced || y + top + b.h > pageH + 0.5)) {
      gaps.push({ before: i, rest: Math.max(0, pageH - y), page });
      page++;
      y = b.h;
    } else y += top + b.h;
    // A very tall block (a long table) fills whole pages and ends inside the last of them.
    while (y > pageH + 0.5 && b.h > pageH) {
      y -= pageH;
      page++;
    }
    mb = b.mb;
    fresh = false;
  });
  return { gaps, pages: page, rest: Math.max(0, pageH - y) };
}
