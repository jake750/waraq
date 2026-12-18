// Editor marks, in PDF user space (points, y up) of their page.

import type { NewField } from "./newFields";
import { paragraphRtl } from "./bidi";

export type Pt = [number, number];
export type Rgb = [number, number, number]; // 0..1
/** x, y = bottom-left corner. */
export type Rect = { x: number; y: number; w: number; h: number };

/**
 * `author`: who wrote it (the annotation's /T), kept for comments that came with the file.
 * `date`: when it was last changed (its /M, in ms), kept until it is changed here.
 */
type Base = { id: string; page: number; author?: string; date?: number };
/**
 * Optional look of drawn marks: `opacity` 0..1 (1 when missing; the highlighter pen is ink at 0.4),
 * `dash` a dashed stroke, and for boxes and ellipses `fill`, how strongly the inside is painted
 * in the mark's colour (0 or missing = empty, 1 = solid).
 */
export type Look = { opacity?: number; dash?: boolean };

export type Mark = Base &
  (
    /**
     * `weight`: one of the stroke sizes (thin, middle, thick); missing = the middle. `text`: the words
     * marked. `comment`, `replies` and `status`: what the reviewer says about them, as on a note.
     * `replace` (strike only): the words that should go in their place (a proofreader's "replace").
     */
    | { kind: "highlight" | "underline" | "strike" | "squiggly"; rects: Rect[]; color: Rgb; text?: string; weight?: number; comment?: string; replies?: Reply[]; status?: NoteStatus; replace?: string }
    /**
     * `poly`: straight sides through the points (a polygon when "closed", a polyline when "open"),
     * written as a Polygon or PolyLine annotation; with `measure`, its area or length is written on it.
     */
    | ({ kind: "ink"; paths: Pt[][]; /** The pen's pressure (0..1) at each point, per path: the stroke is drawn thinner and thicker with it. */ press?: number[][]; color: Rgb; width: number; poly?: "open" | "closed"; measure?: Unit } & Look)
    /**
     * `redact` (rect only): a redaction box; on saving, what is under it is removed from the file.
     * `cloud` (rect only): a scalloped edge, the reviewer's cloud around a passage.
     * `link` (rect only): a link area, written as a Link annotation (to a page or a web address).
     * `field` (rect only): a new form field to fill in (text, check box, list, radio, signature).
     */
    | ({ kind: "rect" | "ellipse"; a: Pt; b: Pt; color: Rgb; width: number; fill?: number; redact?: boolean; cloud?: boolean; link?: LinkTarget; field?: NewField } & Look)
    /** `measure`: a dimension line labelled with its length in that unit. */
    | ({ kind: "line" | "arrow"; a: Pt; b: Pt; color: Rgb; width: number; measure?: Unit } & Look)
    /**
     * `caret`: an insert mark (^) whose tip is at `at`, its text what should go in there.
     * `replies` and `status`: the conversation on the note and its review state.
     * `file`: a file attached to the page at this spot (a FileAttachment comment); `text` describes it.
     */
    | { kind: "note"; at: Pt; text: string; color: Rgb; caret?: boolean; replies?: Reply[]; status?: NoteStatus; file?: { name: string; bytes: Uint8Array } }
    /**
     * `at` = top-left of the box; lines wrap at `width`; `lh` = line spacing × size (1.45 when missing).
     * A box made from the page's own text ("Edit text") takes the original glyphs under `cover` off
     * the page and paints `cover` in `paper`; `face` and `bold` follow the page's font.
     */
    | {
        kind: "text";
        at: Pt;
        width: number;
        text: string;
        size: number;
        color: Rgb;
        align: "start" | "center" | "end" | "justify";
        lh?: number;
        cover?: Rect[];
        paper?: Rgb;
        face?: Face;
        bold?: boolean;
        /** Writing direction; missing = from the text (its first letter). */
        dir?: "rtl" | "ltr";
        /** Text that is found and copied but not seen (OCR: words over a picture of them). */
        invisible?: boolean;
      }
    /** `behind`: under the page's own words (sent to the back while already the bottom mark). */
    | { kind: "image"; box: Rect; bytes: Uint8Array; fmt: "png" | "jpg"; behind?: boolean }
  );

export type MarkKind = Mark["kind"];

/** Units of the measure tool. */
export type Unit = "cm" | "mm" | "in";
/** What the measure tool measures. */
export type MeasureKind = "distance" | "perimeter" | "area";
/** A distance in page points (1/72 inch) as a label: "12.3 cm", "123 mm", "4.85 in". */
export function measureLabel(a: Pt, b: Pt, unit: Unit): string {
  return lengthLabel(Math.hypot(b[0] - a[0], b[1] - a[1]), unit);
}

/** The length of straight sides through `pts` (back to the first point when `closed`). */
export function polyLength(pts: Pt[], closed: boolean): number {
  let len = 0;
  const n = pts.length;
  for (let i = 1; i < n + (closed && n > 2 ? 1 : 0); i++) len += Math.hypot(pts[i % n][0] - pts[i - 1][0], pts[i % n][1] - pts[i - 1][1]);
  return len;
}

/** The area inside a polygon (shoelace formula), in square points. */
export function polyArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** What a measured polygon or polyline says: its area ("12.3 cm²"), or the length along it. */
export function polyLabel(pts: Pt[], closed: boolean, unit: Unit): string {
  if (!closed) return lengthLabel(polyLength(pts, false), unit);
  const sqIn = polyArea(pts) / (72 * 72);
  if (unit === "in") return `${sqIn.toFixed(2)} in²`;
  if (unit === "mm") return `${Math.round(sqIn * 645.16)} mm²`;
  return `${(sqIn * 6.4516).toFixed(1)} cm²`;
}

function lengthLabel(points: number, unit: Unit): string {
  const inches = points / 72;
  if (unit === "in") return `${inches.toFixed(2)} in`;
  if (unit === "mm") return `${Math.round(inches * 25.4)} mm`;
  return `${(inches * 2.54).toFixed(1)} cm`;
}

/** `m` changed by `patch` now: the date it came with no longer holds. */
export function changed(m: Mark, patch: Partial<Mark>): Mark {
  const { date: _, ...next } = { ...m, ...patch } as Mark;
  return next as Mark;
}

/** A text markup (highlight, underline, strike, wavy underline). */
export type Markup = Extract<Mark, { kind: "highlight" | "underline" | "strike" | "squiggly" }>;
export const isMarkup = (m: Mark): m is Markup => m.kind === "highlight" || m.kind === "underline" || m.kind === "strike" || m.kind === "squiggly";
/** What a mark says in words: a note's text, a markup's comment or its replacement. */
export const remarkOf = (m: Mark): string => (m.kind === "note" ? m.text : isMarkup(m) ? (m.replace ?? m.comment ?? "") : "");

/**
 * Where a replacement's caret (^) points: just after the struck words, under their last line, on the
 * side the words end (the left for Arabic). The caret's tip, in page points.
 */
export function replaceCaretAt(m: Pick<Markup, "rects" | "text">): Pt {
  const r = m.rects[m.rects.length - 1];
  return [paragraphRtl(m.text ?? "") ? r.x : r.x + r.w, r.y + r.h * 0.15];
}

/** A reply under a note; `date` in ms. */
export type Reply = { text: string; date?: number; author?: string };
/** A note's review state (PDF /StateModel /Review). */
export type NoteStatus = "accepted" | "rejected" | "done";
/** Review states as written in a PDF, and back. */
export const STATE_NAMES: Record<NoteStatus, string> = { accepted: "Accepted", rejected: "Rejected", done: "Completed" };

/** Where a link goes: a page of this file (0-based) or a web/mail address ("" while not yet set). */
export type LinkTarget = { page: number } | { url: string };

/**
 * What the user typed as a link's target: a page number (1..pages) or an address. Bare domains
 * get https://; anything else that could run code or open a file (javascript:, file:) is refused.
 */
export function parseLinkTarget(input: string, pages: number): LinkTarget | null {
  const s = input.trim();
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= pages ? { page: n - 1 } : null;
  }
  if (/^(https?:\/\/|mailto:)\S+$/i.test(s)) return { url: s };
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return { url: `https://${s}` };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { url: `mailto:${s}` };
  return null;
}

/** A link's target as the user types it back (page numbers from 1). */
export const linkText = (l: LinkTarget) => ("page" in l ? String(l.page + 1) : l.url);

/** The middle stroke size, and what a text markup without a `weight` is drawn at. */
export const MID_WEIGHT = 3;
/**
 * The part of a text line a highlight paints: thin is the lower half (a marker under the words),
 * the middle the whole line, thick a little over it.
 */
export function highlightBand(r: Rect, weight = MID_WEIGHT): Rect {
  if (weight < MID_WEIGHT) return { ...r, h: r.h * 0.5 };
  if (weight > MID_WEIGHT) return { x: r.x, y: r.y - r.h * 0.12, w: r.w, h: r.h * 1.24 };
  return r;
}
/** The thickness of an underline or strike-through on a line `h` tall. */
export const markupLine = (h: number, weight = MID_WEIGHT) => Math.max(0.8, h * (weight < MID_WEIGHT ? 0.04 : weight > MID_WEIGHT ? 0.13 : 0.07));

/** Typefaces a text box can use: the app's sans (default) or a naskh, like most Arabic books. */
export type Face = "sans" | "naskh";
/** The extra font files a text box needs beyond the default regular sans (null: none). */
export type FaceKey = "sans-bold" | "naskh" | "naskh-bold";
export const faceKey = (m: { face?: Face; bold?: boolean }): FaceKey | null =>
  m.face === "naskh" ? (m.bold ? "naskh-bold" : "naskh") : m.bold ? "sans-bold" : null;

export const COLORS: Record<string, Rgb> = {
  yellow: [1, 0.85, 0.2],
  green: [0.45, 0.85, 0.4],
  blue: [0.25, 0.5, 1],
  red: [0.9, 0.2, 0.2],
  black: [0.08, 0.09, 0.13],
};

export const css = ([r, g, b]: Rgb, a = 1) => `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;

let seq = 0;
export const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

/** `#rrggbb` to and from a colour, for the custom colour picker. */
export const hexOf = (c: Rgb) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
export const rgbOf = (hex: string): Rgb => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0, 0, 0];
};

/** Default line spacing of text boxes, as a multiple of the size (room for Arabic marks). */
export const TEXT_LH = 1.45;
