// Documents as data: what the list shows, sorting and filtering, and the text tools. Pure.

import { matchWords } from "../text/fold";
import { countText, plainOf, type Rich } from "../write/engine";
import { PAPERS } from "../convert/paper";
import { loadToolOpts, saveToolOpts } from "../prefs";
import { DEFAULT_SETUP, type PageSetup } from "../write/export";
import { cleanStyles } from "../write/styles";
import type { Version } from "../write/versions";
import type { Source, CiteStyle } from "./cite";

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
export type Reply = { id: string; text: string; at: number };
export type Comment = { replies?: Reply[]; tab?: string; id: string; quote: string; text: string; at: number; done?: boolean };
/** One of a document's texts; the first is `DocBody.doc`, under the name `first`. */
export type Tab = { id: string; name: string; doc: Rich };
export const FIRST_TAB = "first";
export type DocBody = { doc: Rich; tabs?: Tab[]; first?: string; sources?: Source[]; citeStyle?: CiteStyle; setup: PageSetup; comments: Comment[]; versions?: Version[]; /** Where the cursor was. */ at?: number; goal?: number };

export const SEARCH_MAX = 60_000;
export const TRASH_DAYS = 30;

export const blankDoc = (id: string, now: number): DocMeta => ({ id, title: "", text: "", words: 0, created: now, updated: now, opened: now, preview: "", color: null });

export function docDigest(doc: Rich): Pick<DocMeta, "text" | "words"> {
  const text = plainOf(doc);
  return { text: text.slice(0, SEARCH_MAX), words: countText(text).words };
}

/** How wide the text of a document without pages gets, in pixels at 100 %. */
export const READ_PX = { narrow: 620, medium: 820, wide: 1080, full: 0 };
/** What a new document starts with: the writer's own default, when there is one. */
export function defaultSetup(): PageSetup {
  try {
    return cleanSetup(JSON.parse(loadToolOpts("docSetup", { json: "null" }).json) ?? undefined);
  } catch {
    return DEFAULT_SETUP;
  }
}
/** Keeps the paper, the margins and the page mode for new documents; texts in the margins belong to this one. */
export const keepDefaultSetup = ({ size, landscape, margins, color, pageless, width }: PageSetup) => saveToolOpts("docSetup", { json: JSON.stringify({ size, landscape, margins, color, pageless, width }) });

/** A stored setup, with every missing or odd value replaced by the usual one. */
export function cleanSetup(s: Partial<PageSetup> | undefined): PageSetup {
  const d = DEFAULT_SETUP;
  if (!s) return d;
  const mm = (v: unknown, i: number) => (typeof v === "number" && v >= 0 && v <= 80 ? v : d.margins[i]);
  return {
    ...d,
    ...s,
    size: PAPERS.includes(s.size!) ? s.size! : d.size,
    margins: [0, 1, 2, 3].map((i) => mm(s.margins?.[i], i)) as PageSetup["margins"],
    columns: s.columns === 2 || s.columns === 3 ? s.columns : 1,
    color: /^#[0-9a-f]{6}$/i.test(s.color ?? "") ? s.color! : null,
    sizePt: s.sizePt! >= 6 && s.sizePt! <= 40 ? s.sizePt! : d.sizePt,
    lineHeight: s.lineHeight! >= 1 && s.lineHeight! <= 4 ? s.lineHeight! : d.lineHeight,
    lineNumbers: s.lineNumbers === "all" || s.lineNumbers === "page" ? s.lineNumbers : null,
    ...(s.pageless === undefined ? {} : { pageless: s.pageless === true }),
    ...(s.width && s.width in READ_PX ? { width: s.width } : { width: undefined }),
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
/** Something laid out on the pages, in the order it is read; `top` and `bottom` as they lie with no pages at all. */
export type Unit = {
  top: number;
  bottom: number;
  /** Its place in the document. */
  at: number;
  /** What comes before it was a page break. */
  fresh?: boolean;
  /** It holds pages that lie the other way round. */
  turned?: boolean;
  /** A heading: never the last thing on a page. */
  keep?: boolean;
  /** How tall its heading row is, when every page it runs onto repeats it. */
  head?: number;
  /** Its parts (list items, table rows), when it may end on another page than it starts. */
  kids?(): Unit[];
  /** The first line that does not fit above `limit` (its top and its place), or null when none of it should stay. */
  line?(limit: number): { y: number; at: number } | null;
};
/** A page ends here. `end`: where its last line ends; `limit`: where its room does. */
export type Break = { at: number; end: number; limit: number; line: boolean; /** Room taken by the repeated heading row. */ head: number };

/** Where pages end: between blocks, list items and table rows, and between the lines of a paragraph. */
export function breakPages(units: Unit[], room: number): { breaks: Break[]; pages: number; /** Where its last page starts. */ start: number } {
  const breaks: Break[] = [];
  if (!units.length) return { breaks, pages: 1, start: 0 };
  let start = units[0].top;
  let pages = 1;
  const begun = (y: number) => y <= start + 0.5;
  const cut = (at: number, y: number, end: number, line: boolean, head = 0) => {
    breaks.push({ at, end, limit: start + room, line, head });
    start = y - head;
    pages++;
  };
  // False: the first of the list does not fit, so what holds the list goes to the next page with it.
  const place = (list: Unit[], outer: boolean, head = 0): boolean => {
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      const before = (): "outer" | "done" | "no" => {
        let k = i;
        while (k > 0 && list[k - 1].keep && !begun(list[k - 1].top)) k--;
        if (begun(list[k].top)) return "no";
        if (!k) return outer ? "no" : "outer";
        cut(list[k].at, list[k].top, list[k - 1].bottom, false, head);
        return "done";
      };
      if (u.fresh && i) cut(u.at, u.top, list[i - 1].bottom, false);
      while (u.bottom > start + room + 0.5) {
        if (u.kids) {
          const kids = u.kids();
          if (kids.length && place(kids, false, u.head)) break;
        } else if (u.line) {
          const l = u.line(start + room);
          if (l && l.y > Math.max(start, u.top) + 0.5) {
            cut(l.at, l.y, l.y, true);
            continue;
          }
        }
        const did = before();
        if (did === "outer") return false;
        if (did === "done") continue;
        // Taller than a page, and in one piece: it runs on over the pages after it.
        while (u.bottom > start + room + 0.5) {
          start += room;
          pages++;
        }
      }
    }
    return true;
  };
  place(units, true);
  return { breaks, pages, start };
}

/** The same for a document some of whose pages are turned: `papers` says of each page whether it is. */
export function breakRuns(units: Unit[], room: { base: number; turned: number }): { breaks: Break[]; papers: boolean[] } {
  const runs: { units: Unit[]; at: number; turned: boolean }[] = [];
  for (const u of units) {
    const last = runs[runs.length - 1];
    if (u.turned) runs.push({ units: u.kids?.() ?? [], at: u.at, turned: true });
    else if (last && !last.turned) last.units.push(u);
    else runs.push({ units: [u], at: u.at, turned: false });
  }
  const breaks: Break[] = [];
  const papers: boolean[] = [];
  let over: { end: number; limit: number } | null = null;
  for (const r of runs) {
    const tall = r.turned ? room.turned : room.base;
    const found = breakPages(r.units, tall);
    if (over) breaks.push({ at: r.at, ...over, line: false, head: 0 });
    breaks.push(...found.breaks);
    for (let i = 0; i < found.pages; i++) papers.push(r.turned);
    over = { end: r.units.at(-1)?.bottom ?? found.start, limit: found.start + tall };
  }
  return { breaks, papers: papers.length ? papers : [false] };
}
