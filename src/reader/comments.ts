// The comments already in a PDF, for the reader's Comments panel: notes, text boxes, highlights and
// the other markups and drawings, with their text, author, date, replies and (for a highlight or
// other text markup) the words they mark. Read through pdf.js, so the reader needs no pdf-lib.

import { matchWords } from "../text/fold";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { pdfDate } from "../text/pdfDate";
import { pageLayout, type PageLayout } from "../text/search";
import { cleanupIfIdle } from "./pageLease";

export type CommentKind =
  | "note"
  | "text"
  | "highlight"
  | "underline"
  | "strike"
  | "squiggly"
  | "caret"
  | "ink"
  | "rect"
  | "ellipse"
  | "line"
  | "polygon"
  | "polyline"
  | "stamp"
  | "file";

export type Comment = {
  id: string;
  /** 1-based. */
  page: number;
  kind: CommentKind;
  /** What the comment says (may be empty: a bare highlight). */
  text: string;
  author: string;
  /** ms, when the file says. */
  date?: number;
  /** [x1, y1, x2, y2] in user space. */
  rect: [number, number, number, number];
  /** The marked words of a text markup. */
  quote?: string;
  replies: Comment[];
};

const KINDS: Record<string, CommentKind> = {
  Text: "note",
  FreeText: "text",
  Highlight: "highlight",
  Underline: "underline",
  StrikeOut: "strike",
  Squiggly: "squiggly",
  Caret: "caret",
  Ink: "ink",
  Square: "rect",
  Circle: "ellipse",
  Line: "line",
  Polygon: "polygon",
  PolyLine: "polyline",
  Stamp: "stamp",
  FileAttachment: "file",
};
const MARKUPS: CommentKind[] = ["highlight", "underline", "strike", "squiggly"];

/** An annotation as pdf.js's getAnnotations gives it (the fields used here). */
export type RawAnnot = {
  id?: string;
  subtype?: string;
  rect?: ArrayLike<number>;
  contents?: string;
  contentsObj?: { str?: string };
  titleObj?: { str?: string };
  title?: string;
  modificationDate?: string | null;
  creationDate?: string | null;
  inReplyTo?: string;
  quadPoints?: ArrayLike<number> | { x: number; y: number }[][] | null;
  hidden?: boolean;
};

/** Quad points flat (8 numbers a quad), whichever shape pdf.js gave them in. */
function flatQuads(q: RawAnnot["quadPoints"]): number[] {
  if (!q) return [];
  const list = Array.from(q as ArrayLike<unknown>);
  if (list.length && Array.isArray(list[0])) return (list as { x: number; y: number }[][]).flatMap((quad) => quad.flatMap((p) => [p.x, p.y]));
  return list as number[];
}

/** The words under a markup's quads: every letter whose middle is inside one of them, in reading order. */
export function quoteUnder(layout: PageLayout, quads: number[]): string {
  const areas: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let i = 0; i + 7 < quads.length; i += 8) {
    const xs = [quads[i], quads[i + 2], quads[i + 4], quads[i + 6]];
    const ys = [quads[i + 1], quads[i + 3], quads[i + 5], quads[i + 7]];
    areas.push({ x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) });
  }
  let out = "";
  let lastIn = -2;
  for (let k = 0; k < layout.text.length; k++) {
    const b = layout.boxes[k];
    if (!b || b.w <= 0) continue;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    if (!areas.some((a) => cx >= a.x1 && cx <= a.x2 && cy >= a.y1 && cy <= a.y2)) continue;
    // A gap in what is marked (another line, a skipped word) reads as a space.
    if (out && k !== lastIn + 1) out += " ";
    out += layout.text[k];
    lastIn = k;
  }
  return out.replace(/\s+/g, " ").trim();
}

/**
 * The comments of one page: the kinds above (links, form fields and popups are not comments),
 * replies put under the comment they answer, top of the page first.
 */
export function commentsFrom(annots: RawAnnot[], page: number, layout?: PageLayout): Comment[] {
  const all: (Comment & { parent?: string })[] = [];
  annots.forEach((a, i) => {
    const kind = a.subtype ? KINDS[a.subtype] : undefined;
    if (!kind || !a.rect || a.rect.length !== 4) return;
    const r = Array.from(a.rect);
    const text = (a.contentsObj?.str ?? a.contents ?? "").trim();
    const raw = a.modificationDate || a.creationDate;
    const c: Comment & { parent?: string } = {
      id: a.id ?? `${page}-${i}`,
      page,
      kind,
      text,
      author: (a.titleObj?.str ?? a.title ?? "").trim(),
      rect: [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])],
      replies: [],
    };
    const date = raw ? pdfDate(raw) : undefined;
    if (date !== undefined && !Number.isNaN(date)) c.date = date;
    if (layout && MARKUPS.includes(kind)) {
      const quote = quoteUnder(layout, flatQuads(a.quadPoints));
      if (quote) c.quote = quote;
    }
    if (a.inReplyTo) c.parent = a.inReplyTo;
    all.push(c);
  });
  const byId = new Map(all.map((c) => [c.id, c]));
  const top: Comment[] = [];
  for (const c of all) {
    const parent = c.parent ? byId.get(c.parent) : undefined;
    delete c.parent;
    if (parent && parent !== c) parent.replies.push(c);
    else top.push(c);
  }
  // A bare markup with no words under it and no text says nothing: still listed (it is on the page).
  return top.sort((a, b) => b.rect[3] - a.rect[3] || a.rect[0] - b.rect[0]);
}

/** Every page's comments, a page at a time (`onPage` sees the running list and how far it got). */
export async function documentComments(doc: PDFDocumentProxy, onPage?: (found: Comment[], done: number) => void, cancelled = () => false): Promise<Comment[]> {
  const found: Comment[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    if (cancelled()) return found;
    const page = await doc.getPage(i);
    const annots = ((await page.getAnnotations({ intent: "display" }).catch(() => [])) as RawAnnot[]).filter((a) => a.subtype && KINDS[a.subtype]);
    if (annots.length) {
      const needsQuote = annots.some((a) => MARKUPS.includes(KINDS[a.subtype!]));
      const layout = needsQuote ? await pageLayout(doc, i - 1).catch(() => undefined) : undefined;
      found.push(...commentsFrom(annots, i, layout));
    }
    // A walk over every page: what it parsed goes again (pages on screen keep theirs).
    cleanupIfIdle(doc, page, i);
    onPage?.(found, i);
  }
  return found;
}

/** How many comments in all, replies included. */
export const commentCount = (list: Comment[]): number => list.reduce((n, c) => n + 1 + commentCount(c.replies), 0);

/** Whether any of the first `maxPages` pages carries a comment (for "Print without comments"). */
export async function hasComments(doc: PDFDocumentProxy, maxPages = 400, stop: () => boolean = () => false): Promise<boolean> {
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    if (stop()) return false;
    const page = await doc.getPage(n);
    const annots = (await page.getAnnotations()) as RawAnnot[];
    cleanupIfIdle(doc, page, n);
    if (annots.some((a) => a.subtype && a.subtype in KINDS)) return true;
  }
  return false;
}

/** The people who wrote the comments (top level), each once, in the order they first appear. */
export function commentAuthors(list: Comment[]): string[] {
  return [...new Set(list.map((c) => c.author.trim()).filter(Boolean))];
}

/** The comments by one author (null: all) whose words, quote, author or replies match `query` (forgiving). */
export function filterComments(list: Comment[], author: string | null, query: string): Comment[] {
  const words = (c: Comment): string => [c.text, c.quote ?? "", c.author, ...c.replies.map(words)].join(" ");
  return list.filter((c) => (!author || c.author.trim() === author) && (!query.trim() || matchWords(query, words(c))));
}

/**
 * The comments as plain text, one block each: "Page 3 · Highlight · Ali", the quoted words,
 * the comment, then its replies indented. `head(c)` gives the first line (it knows the language).
 */
export function commentsText(list: Comment[], head: (c: Comment) => string): string {
  const block = (c: Comment, indent: string): string[] => [
    indent + head(c),
    ...(c.quote ? [`${indent}“${c.quote}”`] : []),
    ...(c.text ? c.text.split("\n").map((l) => indent + l) : []),
    ...c.replies.flatMap((r) => block(r, indent + "    ")),
  ];
  return list.map((c) => block(c, "").join("\n")).join("\n\n");
}
