// What sits in a page's margins: the header, the footer and the page number, which may differ on the
// first page and on even ones. The editor's pages and the saved PDF both ask here, so they agree.

import { letterDir } from "../text/side";
import type { PageSetup } from "./export";

export type NumberStyle = "n" | "hindi" | "roman";
const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
export function pageNumber(n: number, style: NumberStyle = "n"): string {
  if (style === "hindi") return String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  if (style === "n" || n < 1) return String(n);
  let out = "";
  for (const [v, r] of ROMAN) for (; n >= v; n -= v) out += r;
  return out;
}

export type Side = "left" | "center" | "right";
export type MarginText = { text: string; side: Side; top: boolean; kind: "header" | "footer" | "number" };
export type Which = "default" | "first" | "even";
/** Whose header and footer a page (from 1) has. */
export const whichOf = (s: PageSetup, page: number): Which => (s.skipFirst && page === 1 ? "first" : s.oddEven && page % 2 === 0 ? "even" : "default");
/** The setup's field that holds the header (footer) of those pages. */
export const fieldOf = (which: Which, kind: "header" | "footer"): keyof PageSetup => (which === "first" ? (kind === "header" ? "firstHeader" : "firstFooter") : which === "even" ? (kind === "header" ? "evenHeader" : "evenFooter") : kind);

/** Everything written in the margins of page `page` (from 1) of `total`. */
export function marginTexts(s: PageSetup, page: number, total: number): MarginText[] {
  const which = whichOf(s, page);
  const out: MarginText[] = [];
  const number = s.numbers !== "none" && which !== "first";
  const side = (text: string, taken: boolean): Side => {
    // A line that shares the middle with the page number gives it up.
    const rtl = letterDir(text) === "rtl";
    const a = taken && (s.headAlign ?? "center") === "center" ? "start" : (s.headAlign ?? "center");
    return a === "center" ? "center" : (a === "start") === rtl ? "right" : "left";
  };
  for (const kind of ["header", "footer"] as const) {
    const text = String(s[fieldOf(which, kind)] ?? "").trim();
    if (text) out.push({ text, kind, top: kind === "header", side: side(text, number && s.numbers === "center" && !!s.numbersTop === (kind === "header")) });
  }
  if (number) {
    const add = (s.startAt ?? 1) - 1;
    const text = (s.numberText || "{n}").replace("{n}", pageNumber(page + add, s.numberStyle)).replace("{total}", pageNumber(total + add, s.numberStyle));
    out.push({ text, kind: "number", top: !!s.numbersTop, side: s.numbers === "center" ? "center" : page % 2 ? "right" : "left" });
  }
  return out;
}

/** Plain numbers are drawn with a font every reader has; only words need one of ours. */
const isPlain = (m: MarginText) => m.kind === "number" && /^[\x20-\x7e]+$/.test(m.text);

/** Writes them on the pages of a finished PDF. */
export async function stampMargins(pdf: Uint8Array, s: PageSetup): Promise<Uint8Array> {
  const [{ loadPdf }, { StandardFonts, rgb }, { isolate, writeMarks }, { newId }] = await Promise.all([import("../tools/pages"), import("pdf-lib"), import("../editor/write"), import("../editor/marks")]);
  const doc = await loadPdf(pdf);
  const pages = doc.getPages();
  const size = 9;
  const lh = 1.45;
  const all = pages.map((p, i) => {
    const box = p.getCropBox();
    const pad = Math.max(18, Math.min(box.width, box.height) * 0.045);
    return marginTexts(s, i + 1, pages.length).map((m) => {
      const tall = size * lh * m.text.split("\n").length;
      const room = ((m.top ? s.margins[0] : s.margins[2]) * 72) / 25.4;
      // Midway between the paper's edge and the text, as the editor shows it.
      const gap = Math.max(6, (room - tall) / 2);
      return { m, page: i, x: box.x + pad, width: box.width - pad * 2, y: box.y + (m.top ? box.height - gap : gap + tall) };
    });
  });
  const plain = all.flat().filter((t) => isPlain(t.m));
  if (plain.length) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const i of new Set(plain.map((t) => t.page))) isolate(doc, pages[i]);
    for (const { m, page, x, width, y } of plain) {
      const left = width - font.widthOfTextAtSize(m.text, size);
      pages[page].drawText(m.text, { x: x + (m.side === "left" ? 0 : m.side === "right" ? left : left / 2), y: y - size * 1.1, size, font, color: rgb(0.25, 0.25, 0.28) });
    }
    pdf = await doc.save();
  }
  const marks = all.flat().filter((t) => !isPlain(t.m)).map(({ m, page, x, width, y }) => {
    const start = letterDir(m.text) === "rtl" ? "right" : "left";
    return { id: newId(), page, kind: "text" as const, at: [x, y] as [number, number], width, text: m.text, size, color: [0.25, 0.25, 0.28] as [number, number, number], align: m.side === "center" ? ("center" as const) : m.side === start ? ("start" as const) : ("end" as const), lh };
  });
  return marks.length ? writeMarks(pdf, marks, await (await import("../editor/fonts")).editorFonts(), { flatten: true }) : pdf;
}
