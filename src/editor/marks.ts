// Editor marks, in PDF user space (points, y up) of their page.

export type Pt = [number, number];
export type Rgb = [number, number, number]; // 0..1
/** x, y = bottom-left corner. */
export type Rect = { x: number; y: number; w: number; h: number };

type Base = { id: string; page: number };
/**
 * Optional look of drawn marks: `opacity` 0..1 (1 when missing; the highlighter pen is ink at 0.4),
 * `dash` a dashed stroke, and for boxes and ellipses `fill`, how strongly the inside is painted
 * in the mark's colour (0 or missing = empty, 1 = solid).
 */
export type Look = { opacity?: number; dash?: boolean };

export type Mark = Base &
  (
    /** `weight`: one of the stroke sizes (thin, middle, thick); missing = the middle. */
    | { kind: "highlight" | "underline" | "strike" | "squiggly"; rects: Rect[]; color: Rgb; text?: string; weight?: number }
    | ({ kind: "ink"; paths: Pt[][]; color: Rgb; width: number } & Look)
    /**
     * `redact` (rect only): a redaction box; on saving, what is under it is removed from the file.
     * `cloud` (rect only): a scalloped edge, the reviewer's cloud around a passage.
     */
    | ({ kind: "rect" | "ellipse"; a: Pt; b: Pt; color: Rgb; width: number; fill?: number; redact?: boolean; cloud?: boolean } & Look)
    | ({ kind: "line" | "arrow"; a: Pt; b: Pt; color: Rgb; width: number } & Look)
    /** `caret`: an insert mark (^) whose tip is at `at`, its text what should go in there. */
    | { kind: "note"; at: Pt; text: string; color: Rgb; caret?: boolean }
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
