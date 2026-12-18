// Annotations already in a PDF → editor marks, so they can be moved, restyled or deleted like new
// ones. The kinds the editor can write back are taken out of the file the editor shows and saves
// from (and written again from the marks on save); everything else (links, form fields, stamps
// with pictures, popups of kinds we keep) stays in the file untouched.

import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString, decodePDFRawStream, type PDFDocument, type PDFObject } from "pdf-lib";
import { loadPdf } from "../tools/pages";
import { STATE_NAMES, isMarkup, newId, type Mark, type NoteStatus, type Pt, type Rect, type Rgb } from "./marks";

import { pdfDate } from "../text/pdfDate";
export { pdfDate };

/** Our own entry on filled shapes: how strongly the inside is painted (0..1). Other readers ignore it. */
export const FILL_KEY = "WaraqFill";
/** A text markup's stroke size (thin or thick; the middle is left out). */
export const WEIGHT_KEY = "WaraqWeight";
/** A measure line's unit (cm, mm, in): other apps see a dimension line (/IT /LineDimension) with its length. */
export const MEASURE_KEY = "WaraqMeasure";
/** The pen's pressure along an ink stroke, one array per InkList path (other readers see the appearance). */
export const PRESS_KEY = "WaraqPress";
/** A commented markup's own words (its /Contents holds the comment), so both come back. */
export const QUOTE_KEY = "WaraqQuote";

const num = (o: PDFObject | undefined): number | undefined => (o instanceof PDFNumber ? o.asNumber() : undefined);
const nums = (o: PDFObject | undefined): number[] => (o instanceof PDFArray ? o.asArray().map((x) => num(x) ?? 0) : []);

function text(o: PDFObject | undefined): string {
  return o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : "";
}

/** A colour array (gray, RGB or CMYK) as RGB; undefined when missing or empty. */
export function rgbOfArray(c: number[]): Rgb | undefined {
  if (c.length === 1) return [c[0], c[0], c[0]];
  if (c.length === 3) return [c[0], c[1], c[2]];
  if (c.length === 4) return [(1 - c[0]) * (1 - c[3]), (1 - c[1]) * (1 - c[3]), (1 - c[2]) * (1 - c[3])];
  return undefined;
}

/** Font size and colour from a FreeText default appearance, e.g. "/Helv 12 Tf 0 0 1 rg". */
export function parseDA(da: string): { size: number; color: Rgb } {
  const size = Number(/([\d.]+)\s+Tf/.exec(da)?.[1]) || 12;
  const rg = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(da);
  const g = /([\d.]+)\s+g(?:\s|$)/.exec(da);
  const color: Rgb = rg ? [Number(rg[1]), Number(rg[2]), Number(rg[3])] : g ? [Number(g[1]), Number(g[1]), Number(g[1])] : [0, 0, 0];
  return { size, color };
}

/** QuadPoints (8 numbers per quad, any corner order) as one rect per quad. */
export function quadRects(q: number[]): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i + 7 < q.length; i += 8) {
    const xs = [q[i], q[i + 2], q[i + 4], q[i + 6]];
    const ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]];
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
  }
  return out;
}

/** One annotation as a mark, or null for kinds (and shapes of data) the editor can't write back. */
export function markOf(d: PDFDict, page: number): Mark | null {
  const sub = d.lookup(PDFName.of("Subtype"));
  const kind = sub instanceof PDFName ? sub.decodeText() : "";
  const flags = num(d.lookup(PDFName.of("F"))) ?? 0;
  if (flags & 2) return null; // hidden
  const rect = nums(d.lookup(PDFName.of("Rect")));
  const [x0, y0, x1, y1] = rect.length === 4 ? [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])] : [0, 0, 0, 0];
  const color = rgbOfArray(nums(d.lookup(PDFName.of("C")))) ?? [0, 0, 0];
  const bs = d.lookup(PDFName.of("BS"));
  const width = (bs instanceof PDFDict ? num(bs.lookup(PDFName.of("W"))) : undefined) ?? 1;
  const style = bs instanceof PDFDict ? bs.lookup(PDFName.of("S")) : undefined;
  const dash = style instanceof PDFName && style.decodeText() === "D";
  const ca = num(d.lookup(PDFName.of("CA")));
  const look = { ...(dash ? { dash: true } : {}), ...(ca !== undefined && ca < 1 ? { opacity: ca } : {}) };
  const author = text(d.lookup(PDFName.of("T")));
  const date = pdfDate(text(d.lookup(PDFName.of("M"))));
  const base = { id: newId(), page, ...(author ? { author } : {}), ...(date ? { date } : {}) };
  const contents = text(d.lookup(PDFName.of("Contents")));

  switch (kind) {
    case "Square":
    case "Circle": {
      // RD gives the inner box; without it the border straddles the Rect's edge.
      const rd = nums(d.lookup(PDFName.of("RD")));
      const [l, b, r, t] = rd.length === 4 ? rd : [width / 2, width / 2, width / 2, width / 2];
      const ic = rgbOfArray(nums(d.lookup(PDFName.of("IC"))));
      const fill = ic ? (num(d.lookup(PDFName.of(FILL_KEY))) ?? 1) : 0;
      if (x1 - x0 <= l + r || y1 - y0 <= b + t) return null;
      const be = d.lookup(PDFName.of("BE"));
      const sty = be instanceof PDFDict ? be.lookup(PDFName.of("S")) : undefined;
      const cloud = kind === "Square" && sty instanceof PDFName && sty.decodeText() === "C";
      return { ...base, kind: kind === "Square" ? "rect" : "ellipse", a: [x0 + l, y0 + b], b: [x1 - r, y1 - t], color, width, ...look, ...(fill ? { fill } : {}), ...(cloud ? { cloud } : {}) };
    }
    case "Line": {
      const l = nums(d.lookup(PDFName.of("L")));
      if (l.length !== 4) return null;
      const le = d.lookup(PDFName.of("LE"));
      const ends = le instanceof PDFArray ? le.asArray().map((x) => (x instanceof PDFName ? x.decodeText() : "None")) : [];
      const arrow = /Arrow/.test(ends[1] ?? "");
      const unit = d.lookup(PDFName.of(MEASURE_KEY));
      const u = unit instanceof PDFName ? unit.decodeText() : "";
      const measure = u === "cm" || u === "mm" || u === "in" ? u : undefined;
      return { ...base, kind: arrow ? "arrow" : "line", a: [l[0], l[1]], b: [l[2], l[3]], color, width, ...look, ...(measure ? { measure } : {}) };
    }
    case "Ink": {
      const list = d.lookup(PDFName.of("InkList"));
      if (!(list instanceof PDFArray)) return null;
      const paths = list.asArray().map((p) => {
        const n = nums(p instanceof PDFRef ? d.context.lookup(p) : p);
        const pts: Pt[] = [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
        return pts;
      });
      if (!paths.some((p) => p.length)) return null;
      const pl = d.lookup(PDFName.of(PRESS_KEY));
      const press = pl instanceof PDFArray ? pl.asArray().map((p) => nums(p instanceof PDFRef ? d.context.lookup(p) : p)) : null;
      // Only when it fits the strokes: another app may have changed them since.
      if (press && press.length === paths.length && paths.every((p, i) => p.length > 0 && p.length === press[i].length)) return { ...base, kind: "ink", paths, press, color, width, ...look };
      return { ...base, kind: "ink", paths: paths.filter((p) => p.length), color, width, ...look };
    }
    case "Polygon":
    case "PolyLine": {
      const n = nums(d.lookup(PDFName.of("Vertices")));
      const pts: Pt[] = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
      if (pts.length < 2) return null;
      const unit = d.lookup(PDFName.of(MEASURE_KEY));
      const u = unit instanceof PDFName ? unit.decodeText() : "";
      const measure = u === "cm" || u === "mm" || u === "in" ? u : undefined;
      return { ...base, kind: "ink", paths: [pts], poly: kind === "Polygon" ? "closed" : "open", color, width, ...look, ...(measure ? { measure } : {}) };
    }
    case "Highlight":
    case "Underline":
    case "StrikeOut":
    case "Squiggly": {
      const rects = quadRects(nums(d.lookup(PDFName.of("QuadPoints"))));
      if (!rects.length) return null;
      const k = kind === "Highlight" ? "highlight" : kind === "Underline" ? "underline" : kind === "Squiggly" ? "squiggly" : "strike";
      const weight = num(d.lookup(PDFName.of(WEIGHT_KEY)));
      // Ours keep the marked words apart when there is a comment; elsewhere /Contents is all there is.
      const quote = text(d.lookup(PDFName.of(QUOTE_KEY)));
      const words = quote ? { text: quote, ...(contents ? { comment: contents } : {}) } : contents ? { text: contents } : {};
      return { ...base, kind: k, rects, color, ...words, ...(weight ? { weight } : {}) };
    }
    case "Text":
      return rect.length === 4 ? { ...base, kind: "note", at: [x0, y1], text: contents, color } : null;
    case "FileAttachment": {
      // The attached file comes with the note, so saving again keeps it.
      const fs = d.lookup(PDFName.of("FS"));
      if (!(fs instanceof PDFDict) || rect.length !== 4) return null;
      const ef = fs.lookup(PDFName.of("EF"));
      const stream = ef instanceof PDFDict ? (ef.lookup(PDFName.of("UF")) ?? ef.lookup(PDFName.of("F"))) : undefined;
      if (!(stream instanceof PDFRawStream)) return null;
      let bytes: Uint8Array;
      try {
        bytes = stream.dict.get(PDFName.of("Filter")) ? decodePDFRawStream(stream).decode() : stream.contents;
      } catch {
        return null; // a filter we can't undo: the comment stays in the file as it is
      }
      const name = (text(fs.lookup(PDFName.of("UF"))) || text(fs.lookup(PDFName.of("F"))) || "attachment").split(/[\\/]/).pop()!;
      return { ...base, kind: "note", at: [x0, y1], text: contents === name ? "" : contents, color, file: { name, bytes } };
    }
    case "Caret":
      // The tip of the ^ is the top middle of its box.
      return rect.length === 4 ? { ...base, kind: "note", caret: true, at: [(x0 + x1) / 2, y1 - 1], text: contents, color } : null;
    case "FreeText": {
      if (rect.length !== 4 || !contents.trim()) return null;
      const { size, color: c } = parseDA(text(d.lookup(PDFName.of("DA"))) || "");
      const q = num(d.lookup(PDFName.of("Q"))) ?? 0;
      return { ...base, kind: "text", at: [x0 + 2, y1 - 2], width: Math.max(30, x1 - x0 - 4), text: contents, size, color: c, align: q === 1 ? "center" : q === 2 ? "end" : "start" };
    }
    default:
      return null;
  }
}

/**
 * The marks for every annotation the editor can edit, and the PDF without those annotations (and
 * their popups). `bytes` is the input itself when there is nothing to take out.
 */
export async function importAnnots(input: Uint8Array, parsed?: PDFDocument): Promise<{ bytes: Uint8Array; marks: Mark[]; pdf?: PDFDocument }> {
  let pdf: PDFDocument;
  try {
    // `parsed` (the same bytes, already loaded by the caller) saves a parse; it is changed here.
    pdf = parsed ?? (await loadPdf(input.slice()));
  } catch {
    return { bytes: input, marks: [] };
  }
  const marks: Mark[] = [];
  pdf.getPages().forEach((page, i) => {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) return;
    const drop = new Set<PDFObject>();
    const popups = new Set<PDFObject>();
    const byRef = new Map<PDFObject, Mark>();
    const replies: [PDFObject, PDFDict][] = [];
    for (const ref of annots.asArray()) {
      const d = pdf.context.lookup(ref);
      if (!(d instanceof PDFDict)) continue;
      // Replies and review states belong to the note they answer: read once the notes are.
      if (d.get(PDFName.of("IRT"))) {
        replies.push([ref, d]);
        continue;
      }
      const m = markOf(d, i);
      if (!m) continue;
      marks.push(m);
      byRef.set(ref, m);
      drop.add(ref);
      const pop = d.get(PDFName.of("Popup"));
      if (pop) popups.add(pop);
    }
    // Replace text: a strike-out grouped under a caret (/RT /Group) is one mark, the caret's words its replacement.
    for (const [ref, d] of replies) {
      const rt = d.lookup(PDFName.of("RT"));
      if (!(rt instanceof PDFName) || rt.decodeText() !== "Group") continue;
      const capRef = d.get(PDFName.of("IRT"))!;
      const caret = byRef.get(capRef);
      const strike = caret?.kind === "note" && caret.caret ? markOf(d, i) : null;
      if (!caret || strike?.kind !== "strike") continue;
      strike.replace = caret.kind === "note" ? caret.text : "";
      marks.splice(marks.indexOf(caret), 1, strike);
      byRef.delete(capRef);
      byRef.set(ref, strike);
      drop.add(ref);
      const pop = d.get(PDFName.of("Popup"));
      if (pop) popups.add(pop);
    }
    for (const [ref, d] of replies) {
      if (drop.has(ref)) continue;
      const parent = byRef.get(d.get(PDFName.of("IRT"))!);
      if (parent?.kind !== "note" && !(parent && isMarkup(parent))) continue; // an answer to something kept in the file stays with it
      const model = text(d.lookup(PDFName.of("StateModel")));
      if (model) {
        if (model !== "Review") continue;
        const state = text(d.lookup(PDFName.of("State")));
        const status = (Object.keys(STATE_NAMES) as NoteStatus[]).find((k) => STATE_NAMES[k] === state);
        if (status) parent.status = status;
        else delete parent.status;
      } else {
        const date = pdfDate(text(d.lookup(PDFName.of("M"))));
        const author = text(d.lookup(PDFName.of("T")));
        parent.replies = [...(parent.replies ?? []), { text: text(d.lookup(PDFName.of("Contents"))), ...(date ? { date } : {}), ...(author ? { author } : {}) }];
      }
      drop.add(ref);
      const pop = d.get(PDFName.of("Popup"));
      if (pop) popups.add(pop);
    }
    if (!drop.size) return;
    const keep = annots.asArray().filter((r) => !drop.has(r) && !popups.has(r));
    page.node.set(PDFName.of("Annots"), pdf.context.obj(keep));
  });
  // `pdf` is handed back (the form fields are read from it next): annotations other than marks are untouched.
  if (!marks.length) return { bytes: input, marks, pdf };
  return { bytes: await pdf.save({ useObjectStreams: true }), marks, pdf };
}
