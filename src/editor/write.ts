// Marks → a new PDF. Highlights, drawings, shapes, notes and images become standard annotations
// with appearance streams (so every reader shows them). Text boxes are drawn into the page as real,
// shaped text (fontkit joins Arabic; pdf-lib writes ToUnicode, so the text stays selectable).
// `flatten` draws the annotation appearances into the page instead (notes stay notes).

import { jpegOrientation, orientMatrix } from "../convert/exif";
import { addFields } from "./newFields";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,

  PDFPage,
  PDFRef,
  PDFString,
  degrees,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
} from "pdf-lib";
import { loadPdf } from "../tools/pages";
import { paragraphRtl, visualRuns } from "./bidi";
import { markArea, markBounds, overlaps, smoothCurve } from "./geometry";
import { FILL_KEY, MEASURE_KEY, PRESS_KEY, QUOTE_KEY, WEIGHT_KEY } from "./annots";
import { pressPolygons } from "./pen";
import { MID_WEIGHT, STATE_NAMES, hexOf, isMarkup, replaceCaretAt, measureLabel, polyLabel, TEXT_LH, newId, faceKey, highlightBand, markupLine, type FaceKey, type Mark, type Pt, type Rect, type Rgb } from "./marks";
import { removePageText } from "./unprint";
import { caretPts, cloudCurves, cloudSize, squiggle } from "./shapes";

export type FontPair = { arabic: Uint8Array; latin: Uint8Array };
/** The default fonts, plus the extra faces text boxes ask for (a missing one falls back to the default). */
export type EditorFonts = FontPair & { faces?: Partial<Record<FaceKey, FontPair>> };
/** `colorNames`: what each colour means ("#rrggbb" → "Dialogue"), written as the comment's subject (/Subj). */
export type WriteOpts = { flatten: boolean; colorNames?: Record<string, string> };

const f = (n: number) => (Math.round(n * 100) / 100).toString();
const col = ([r, g, b]: Rgb) => `${f(r)} ${f(g)} ${f(b)}`;

type Ap = { bbox: [number, number, number, number]; content: string; resources?: Record<string, unknown>; extra?: (r: PDFRef) => void };

function bounds(points: Pt[], pad: number): [number, number, number, number] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}
const rectPts = (r: Rect): Pt[] => [
  [r.x, r.y],
  [r.x + r.w, r.y + r.h],
];

function ellipsePath(x0: number, y0: number, x1: number, y1: number): string {
  const k = 0.5523;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  return [
    `${f(cx + rx)} ${f(cy)} m`,
    `${f(cx + rx)} ${f(cy + ry * k)} ${f(cx + rx * k)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)} c`,
    `${f(cx - rx * k)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)} c`,
    `${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)} c`,
    `${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)} c`,
  ].join("\n");
}

function arrowHead(a: Pt, b: Pt, width: number): string {
  const len = Math.max(8, width * 4);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const p = (d: number): Pt => [b[0] - len * Math.cos(ang + d), b[1] - len * Math.sin(ang + d)];
  const [l, r] = [p(0.45), p(-0.45)];
  return `${f(l[0])} ${f(l[1])} m ${f(b[0])} ${f(b[1])} l ${f(r[0])} ${f(r[1])} l S`;
}

type Drawn = Extract<Mark, { kind: "ink" | "rect" | "ellipse" | "line" | "arrow" }>;

/** Stroke style and transparency shared by drawn marks: content prefix, resources and annotation entries. */
export function lookOf(m: Drawn): { pre: string; gs?: Record<string, unknown>; entries: Record<string, unknown> } {
  const o = m.opacity ?? 1;
  const dash = m.dash ? [m.width * 3, m.width * 2] : null;
  const pre = (o < 1 ? "/GS0 gs " : "") + (dash ? `[${dash.map(f).join(" ")}] 0 d ` : "");
  return {
    pre,
    gs: o < 1 ? { GS0: { CA: o, ca: o } } : undefined,
    entries: {
      ...(o < 1 ? { CA: o } : {}),
      BS: { W: m.width, ...(dash ? { S: PDFName.of("D"), D: dash } : {}) },
    },
  };
}

/** Appearance and annotation entries for one mark (everything but text boxes). */
function describe(m: Exclude<Mark, { kind: "text" }>): { subtype: string; ap: Ap; entries: Record<string, unknown> } {
  switch (m.kind) {
    case "highlight":
    case "underline":
    case "strike":
    case "squiggly": {
      const quads = m.rects.flatMap((r) => [r.x, r.y + r.h, r.x + r.w, r.y + r.h, r.x, r.y, r.x + r.w, r.y]);
      const bands = m.kind === "highlight" ? m.rects.map((r) => highlightBand(r, m.weight)) : m.rects;
      const bbox = bounds(bands.flatMap(rectPts), 1);
      const content =
        m.kind === "highlight"
          ? `/GS0 gs ${col(m.color)} rg ${bands.map((r) => `${f(r.x)} ${f(r.y)} ${f(r.w)} ${f(r.h)} re`).join(" ")} f`
          : m.kind === "squiggly"
            ? `${col(m.color)} RG 1 j ` +
              m.rects
                .map((r) => {
                  const [s, ...rest] = squiggle(r, m.weight);
                  return `${f(markupLine(r.h, m.weight) * 0.8)} w ${f(s[0])} ${f(s[1])} m ${rest.map(([x, y]) => `${f(x)} ${f(y)} l`).join(" ")} S`;
                })
                .join(" ")
          : `${col(m.color)} RG ` +
            m.rects
              .map((r) => {
                const t = markupLine(r.h, m.weight);
                const y = m.kind === "underline" ? r.y + t : r.y + r.h * 0.48;
                return `${f(t)} w ${f(r.x)} ${f(y)} m ${f(r.x + r.w)} ${f(y)} l S`;
              })
              .join(" ");
      return {
        subtype: { highlight: "Highlight", underline: "Underline", strike: "StrikeOut", squiggly: "Squiggly" }[m.kind],
        ap: { bbox, content, resources: m.kind === "highlight" ? { ExtGState: { GS0: { BM: "Multiply", ca: 1 } } } : undefined },
        // The comment is what other readers show in the markup's pop-up; without one, the marked words.
        entries: {
          QuadPoints: quads,
          ...(m.comment ? { Contents: PDFHexString.fromText(m.comment), ...(m.text ? { [QUOTE_KEY]: PDFHexString.fromText(m.text) } : {}) } : m.text ? { Contents: PDFHexString.fromText(m.text) } : {}),
          ...(m.weight && m.weight !== MID_WEIGHT ? { [WEIGHT_KEY]: m.weight } : {}),
        },
      };
    }
    case "ink": {
      const pts = m.paths.flat();
      const look = lookOf(m);
      if (m.poly) {
        // Straight sides; a measured one has its area or length written at its middle.
        const closed = m.poly === "closed";
        const v = m.paths[0];
        const sides = `${v.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? "l" : "m"}`).join(" ")}${closed ? " h" : ""} S`;
        const label = m.measure ? polyLabel(v, closed, m.measure) : "";
        const b = markBounds(m);
        const [mx, my] = [b.x + b.w / 2, b.y + b.h / 2];
        const tw = label.length * 9 * 0.52;
        const text = label
          ? ` [] 0 d 1 1 1 rg ${f(mx - tw / 2 - 2)} ${f(my - 4)} ${f(tw + 4)} 11 re f BT /Helv 9 Tf ${col(m.color)} rg ${f(mx - tw / 2)} ${f(my - 1.5)} Td (${label}) Tj ET`
          : "";
        const gs = look.gs ? { ExtGState: look.gs } : {};
        return {
          subtype: closed ? "Polygon" : "PolyLine",
          ap: {
            bbox: bounds([...v, [mx - tw / 2 - 4, my - 6], [mx + tw / 2 + 4, my + 9]], Math.max(4, m.width * 2)),
            content: look.pre + `${col(m.color)} RG ${f(m.width)} w 1 J 1 j ${sides}${text}`,
            resources: { ...gs, ...(label ? { Font: { Helv: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" } } } : {}) },
          },
          entries: {
            Vertices: v.flat(),
            ...look.entries,
            ...(label ? { IT: PDFName.of(closed ? "PolygonDimension" : "PolyLineDimension"), Contents: PDFHexString.fromText(label), [MEASURE_KEY]: PDFName.of(m.measure!) } : {}),
          },
        };
      }
      if (m.press) {
        // Follows the pen's pressure: one filled outline, so a see-through stroke has no darker joints.
        const body = m.paths.flatMap((p, i) => pressPolygons(p, m.press![i], m.width)).map((poly) => poly.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? "l" : "m"}`).join(" ") + " h").join(" ");
        return {
          subtype: "Ink",
          ap: { bbox: bounds(pts, m.width * 1.7), content: `${m.opacity !== undefined && m.opacity < 1 ? "/GS0 gs " : ""}${col(m.color)} rg ${body} f`, resources: look.gs && { ExtGState: look.gs } },
          entries: { InkList: m.paths.map((p) => p.flat()), ...look.entries, [PRESS_KEY]: m.press },
        };
      }
      const content =
        look.pre +
        `${col(m.color)} RG ${f(m.width)} w 1 J 1 j ` +
        m.paths
          .map((p) => {
            // The same smooth curve the editor shows (a single tap stays a round dot).
            const { start, curves } = smoothCurve(p);
            const body = curves.length
              ? curves.map((c) => c.map(([x, y]) => `${f(x)} ${f(y)}`).join(" ") + " c").join(" ")
              : `${f(start[0] + 0.01)} ${f(start[1])} l`;
            return `${f(start[0])} ${f(start[1])} m ${body} S`;
          })
          .join(" ");
      return {
        subtype: "Ink",
        ap: { bbox: bounds(pts, m.width), content, resources: look.gs && { ExtGState: look.gs } },
        entries: { InkList: m.paths.map((p) => p.flat()), ...look.entries },
      };
    }
    case "rect":
    case "ellipse": {
      const [x0, y0, x1, y1] = [Math.min(m.a[0], m.b[0]), Math.min(m.a[1], m.b[1]), Math.max(m.a[0], m.b[0]), Math.max(m.a[1], m.b[1])];
      const cloud = m.kind === "rect" && m.cloud ? cloudCurves(x0, y0, x1, y1, cloudSize(x1 - x0, y1 - y0)) : null;
      const path = cloud
        ? `${f(cloud.start[0])} ${f(cloud.start[1])} m ` + cloud.curves.map((c) => c.map(([x, y]) => `${f(x)} ${f(y)}`).join(" ") + " c").join(" ") + " h"
        : m.kind === "rect"
          ? `${f(x0)} ${f(y0)} ${f(x1 - x0)} ${f(y1 - y0)} re`
          : ellipsePath(x0, y0, x1, y1);
      // A cloud's scallops stand out past the box by about half their size.
      const out = m.width + (cloud ? cloudSize(x1 - x0, y1 - y0) * 0.7 : 0);
      const look = lookOf(m);
      const o = m.opacity ?? 1;
      const fill = Math.max(0, Math.min(1, m.fill ?? 0));
      // The inside is painted first (with its own transparency), then the outline over it.
      const inside = fill ? `q /GSF gs ${col(m.color)} rg ${path} f Q ` : "";
      const gs = { ...(look.gs ?? {}), ...(fill ? { GSF: { ca: fill * o } } : {}) };
      return {
        subtype: m.kind === "rect" ? "Square" : "Circle",
        ap: {
          bbox: [x0 - out, y0 - out, x1 + out, y1 + out],
          content: inside + look.pre + `${col(m.color)} RG ${f(m.width)} w 1 j ${path} S`,
          resources: Object.keys(gs).length ? { ExtGState: gs } : undefined,
        },
        // RD: the box inside the Rect (the border's room), so the shape reads back at its own size.
        entries: {
          ...look.entries,
          RD: [out, out, out, out],
          ...(fill ? { IC: [...m.color], [FILL_KEY]: fill } : {}),
          ...(cloud ? { BE: { S: PDFName.of("C"), I: 1 } } : {}),
        },
      };
    }
    case "line":
    case "arrow": {
      const look = lookOf(m);
      if (m.measure) {
        // A dimension line: bars across both ends and its length written over its middle.
        const label = measureLabel(m.a, m.b, m.measure);
        const ang = Math.atan2(m.b[1] - m.a[1], m.b[0] - m.a[0]);
        const [nx, ny] = [-Math.sin(ang) * 5, Math.cos(ang) * 5];
        const bar = (p: Pt) => `${f(p[0] - nx)} ${f(p[1] - ny)} m ${f(p[0] + nx)} ${f(p[1] + ny)} l`;
        const [mx, my] = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2];
        const tw = label.length * 9 * 0.52;
        const content =
          look.pre +
          `${col(m.color)} RG ${f(m.width)} w 0 J ${f(m.a[0])} ${f(m.a[1])} m ${f(m.b[0])} ${f(m.b[1])} l ${bar(m.a)} ${bar(m.b)} S [] 0 d ` +
          `1 1 1 rg ${f(mx - tw / 2 - 2)} ${f(my + 3)} ${f(tw + 4)} 11 re f BT /Helv 9 Tf ${col(m.color)} rg ${f(mx - tw / 2)} ${f(my + 5.5)} Td (${label}) Tj ET`;
        const gs = look.gs ? { ExtGState: look.gs } : {};
        return {
          subtype: "Line",
          ap: { bbox: bounds([m.a, m.b, [mx - tw / 2 - 4, my + 16], [mx + tw / 2 + 4, my + 16]], 8), content, resources: { ...gs, Font: { Helv: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" } } } },
          entries: { L: [...m.a, ...m.b], ...look.entries, LE: [PDFName.of("Butt"), PDFName.of("Butt")], Cap: true, IT: PDFName.of("LineDimension"), Contents: PDFHexString.fromText(label), [MEASURE_KEY]: PDFName.of(m.measure) },
        };
      }
      const content =
        look.pre +
        `${col(m.color)} RG ${f(m.width)} w 1 J 1 j ${f(m.a[0])} ${f(m.a[1])} m ${f(m.b[0])} ${f(m.b[1])} l S` +
        // The arrow head is always solid, even on a dashed line.
        (m.kind === "arrow" ? " [] 0 d " + arrowHead(m.a, m.b, m.width) : "");
      return {
        subtype: "Line",
        ap: { bbox: bounds([m.a, m.b], Math.max(10, m.width * 5)), content, resources: look.gs && { ExtGState: look.gs } },
        entries: { L: [...m.a, ...m.b], ...look.entries, LE: [PDFName.of("None"), PDFName.of(m.kind === "arrow" ? "OpenArrow" : "None")] },
      };
    }
    case "note": {
      const [x, y] = m.at;
      if (m.caret) {
        const [a, tip, b] = caretPts(m.at);
        return {
          subtype: "Caret",
          ap: { bbox: [a[0] - 1, a[1] - 1, b[0] + 1, tip[1] + 1], content: `${col(m.color)} RG 1.4 w 1 J 1 j ${f(a[0])} ${f(a[1])} m ${f(tip[0])} ${f(tip[1])} l ${f(b[0])} ${f(b[1])} l S` },
          entries: { Contents: PDFHexString.fromText(m.text), RD: [0, 0, 0, 0] },
        };
      }
      if (m.file) {
        // A paperclip on a small tile; the file itself is attached by the caller (FS).
        const clip = `${f(x + 12)} ${f(y - 5)} m ${f(x + 12)} ${f(y - 14)} l ${f(x + 12)} ${f(y - 17)} ${f(x + 6)} ${f(y - 17)} ${f(x + 6)} ${f(y - 14)} c ${f(x + 6)} ${f(y - 6)} l ${f(x + 6)} ${f(y - 3)} ${f(x + 10)} ${f(y - 3)} ${f(x + 10)} ${f(y - 6)} c ${f(x + 10)} ${f(y - 13)} l ${f(x + 9)} ${f(y - 13)} m ${f(x + 8)} ${f(y - 13)} l`;
        return {
          subtype: "FileAttachment",
          ap: { bbox: [x, y - 20, x + 20, y], content: `${col(m.color)} rg 0.3 0.3 0.3 RG 0.6 w ${f(x)} ${f(y - 20)} 20 20 re B 0.15 0.15 0.15 RG 1.2 w 1 J 1 j ${clip} S` },
          entries: { Contents: PDFHexString.fromText(m.text || m.file.name), Name: PDFName.of("Paperclip") },
        };
      }
      const content = `${col(m.color)} rg 0.3 0.3 0.3 RG 0.6 w ${f(x)} ${f(y - 20)} 20 20 re B 0 0 0 RG 1 w ${f(x + 4)} ${f(y - 7)} m ${f(x + 16)} ${f(y - 7)} l ${f(x + 4)} ${f(y - 11)} m ${f(x + 16)} ${f(y - 11)} l ${f(x + 4)} ${f(y - 15)} m ${f(x + 12)} ${f(y - 15)} l S`;
      return {
        subtype: "Text",
        ap: { bbox: [x, y - 20, x + 20, y], content },
        entries: { Contents: PDFHexString.fromText(m.text), Name: PDFName.of("Comment"), Open: false },
      };
    }
    case "image": {
      const { x, y, w, h } = m.box;
      // The box is the photo as seen on screen; a JPEG stored sideways is turned by its EXIF tag.
      const cm = orientMatrix(m.fmt === "jpg" ? jpegOrientation(m.bytes) : 1, x, y, w, h).map(f).join(" ");
      return { subtype: "Stamp", ap: { bbox: [x, y, x + w, y + h], content: `q ${cm} cm /Im0 Do Q` }, entries: {} };
    }
  }
}

/**
 * Wraps the page's existing content in q/Q so our drawing starts from a clean graphics state (a
 * page that leaves its scale or colour changed at the end would otherwise move or tint what we add).
 */
export function isolate(pdf: PDFDocument, page: PDFPage) {
  const ctx = pdf.context;
  const raw = page.node.get(PDFName.of("Contents"));
  if (!raw) return; // an empty page: nothing to wrap
  const resolved = ctx.lookup(raw);
  const arr = resolved instanceof PDFArray ? resolved : ctx.obj([raw]);
  arr.insert(0, ctx.register(ctx.stream("q")));
  arr.push(ctx.register(ctx.stream("Q")));
  page.node.set(PDFName.of("Contents"), arr);
}

/** The part of a fontkit font used to draw glyph outlines. */
type Fk = {
  unitsPerEm: number;
  hasGlyphForCodePoint(cp: number): boolean;
  layout(text: string): {
    glyphs: { path: { commands: { command: string; args: number[] }[] } }[];
    positions: { xAdvance: number; xOffset: number; yOffset: number }[];
    advanceWidth: number;
  };
};

/**
 * Fonts for drawing text. With `outline`, text is drawn as those fonts' glyph outlines (book faces
 * that don't survive font subsetting), over an invisible copy in `arabic`/`latin` for search and copy.
 */
export type Fonts = { arabic: PDFFont; latin: PDFFont; hasAr(cp: number): boolean; hasLat(cp: number): boolean; outline?: { arabic: Fk; latin: Fk } };

/** `base` with its look taken from `pair`, drawn as outlines. */
export async function outlineFonts(base: Fonts, pair: FontPair): Promise<Fonts> {
  const fontkit = (await import("@pdf-lib/fontkit")).default;
  const ar = fontkit.create(pair.arabic as never) as unknown as Fk;
  const lat = fontkit.create(pair.latin as never) as unknown as Fk;
  return { ...base, hasAr: (cp) => ar.hasGlyphForCodePoint(cp), hasLat: (cp) => lat.hasGlyphForCodePoint(cp), outline: { arabic: ar, latin: lat } };
}

type Piece = { text: string; font: PDFFont; rtl: boolean; fk?: Fk };

/** Characters drawn as their mirror image in right-to-left text (Unicode Bidi_Mirrored, the common ones). */
const MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«", "‹": "›", "›": "‹" };
/** Whether the shaper (fontkit) lays `text` out right to left: it does when its first script is Arabic or Hebrew. */
const shapedRtl = (text: string) => /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(text);

/**
 * `text` (one piece, logical order) as it must be handed to the shaper so its glyphs come out in
 * visual order: mirrored brackets when right to left, and reversed when the shaper wouldn't turn
 * it itself (brackets and punctuation in Arabic, which the Latin font draws; Arabic-Indic digits,
 * which read left to right though the shaper takes them for Arabic).
 */
export function shaperText(text: string, rtl: boolean): string {
  const t = rtl ? Array.from(text, (c) => MIRROR[c] ?? c).join("") : text;
  return shapedRtl(t) === rtl ? t : [...t].reverse().join("");
}

const pieceWidth = (p: Piece, text: string, size: number) =>
  p.fk ? (p.fk.layout(text).advanceWidth * size) / p.fk.unitsPerEm : p.font.widthOfTextAtSize(text, size);

const n2 = (v: number) => Math.round(v * 100) / 100;
/** `text` in `fk` as one SVG path, y pointing down (as pdf-lib's drawSvgPath wants), in font units. */
function glyphPath(fk: Fk, text: string): string {
  const run = fk.layout(text);
  let pen = 0;
  const out: string[] = [];
  run.glyphs.forEach((g, i) => {
    const pos = run.positions[i];
    const ox = pen + pos.xOffset;
    const oy = pos.yOffset;
    const pt = (x: number, y: number) => `${n2(ox + x)} ${n2(-(oy + y))}`;
    for (const c of g.path.commands) {
      const a = c.args;
      if (c.command === "moveTo") out.push(`M${pt(a[0], a[1])}`);
      else if (c.command === "lineTo") out.push(`L${pt(a[0], a[1])}`);
      else if (c.command === "quadraticCurveTo") out.push(`Q${pt(a[0], a[1])} ${pt(a[2], a[3])}`);
      else if (c.command === "bezierCurveTo") out.push(`C${pt(a[0], a[1])} ${pt(a[2], a[3])} ${pt(a[4], a[5])}`);
      else if (c.command === "closePath") out.push("Z");
    }
    pen += pos.xAdvance;
  });
  return out.join("");
}

/** Embeds both editor fonts (subset) into `pdf`. */
export async function embedFonts(pdf: PDFDocument, fonts: FontPair): Promise<Fonts> {
  // fontkit is ~half the editor chunk: load it only when a file is actually written.
  const fontkit = (await import("@pdf-lib/fontkit")).default;
  pdf.registerFontkit(fontkit);
  const ar = fontkit.create(fonts.arabic as never);
  const lat = fontkit.create(fonts.latin as never);
  return {
    arabic: await pdf.embedFont(fonts.arabic, { subset: true }),
    latin: await pdf.embedFont(fonts.latin, { subset: true }),
    hasAr: (cp) => ar.hasGlyphForCodePoint(cp),
    hasLat: (cp) => lat.hasGlyphForCodePoint(cp),
  };
}

/** One visual run split into pieces drawable with a single font, in visual order. */
function pieces(run: { text: string; rtl: boolean }, fonts: Fonts): Piece[] {
  const out: Piece[] = [];
  for (const ch of run.text) {
    const cp = ch.codePointAt(0)!;
    const ar = /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(ch) || (run.rtl && fonts.hasAr(cp)) || !fonts.hasLat(cp);
    const font = ar ? fonts.arabic : fonts.latin;
    const last = out[out.length - 1];
    if (last && last.font === font) last.text += ch;
    else out.push({ text: ch, font, rtl: run.rtl, fk: fonts.outline && (ar ? fonts.outline.arabic : fonts.outline.latin) });
  }
  return run.rtl ? out.reverse() : out;
}

export function lineLayout(line: string, rtlPara: boolean, size: number, fonts: Fonts) {
  const ps = visualRuns(line, rtlPara ? "rtl" : "ltr").flatMap((r) => pieces(r, fonts));
  const widths = ps.map((p) => pieceWidth(p, p.text, size));
  return { ps, widths, width: widths.reduce((a, b) => a + b, 0) };
}

export function wrap(text: string, width: number, size: number, fonts: Fonts, rtl: boolean): string[] {
  // A line's width is its words' widths plus its spaces: each word is shaped once, not every
  // longer line again (book faces are slow to shape).
  const seen = new Map<string, number>();
  const wordW = (w: string) => {
    let v = seen.get(w);
    if (v === undefined) seen.set(w, (v = lineLayout(w, rtl, size, fonts).width));
    return v;
  };
  const space = lineLayout(" ", rtl, size, fonts).width;
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    let curW = 0;
    for (const word of para.split(" ")) {
      const w = wordW(word);
      if (cur && curW + space + w > width) {
        lines.push(cur);
        cur = word;
        curW = w;
      } else {
        curW = cur ? curW + space + w : w;
        cur = cur ? `${cur} ${word}` : word;
      }
    }
    lines.push(cur);
  }
  return lines;
}

export function drawTextBox(page: PDFPage, m: Extract<Mark, { kind: "text" }>, fonts: Fonts) {
  const r = (page.getRotation().angle * Math.PI) / 180;
  const right: Pt = [Math.cos(r), Math.sin(r)];
  const down: Pt = [Math.sin(r), -Math.cos(r)];
  const at = (lx: number, ly: number): Pt => [m.at[0] + right[0] * lx + down[0] * ly, m.at[1] + right[1] * lx + down[1] * ly];
  const lh = m.size * (m.lh ?? TEXT_LH);
  let row = 0;
  for (const para of m.text.split("\n")) {
    const rtl = m.dir ? m.dir === "rtl" : paragraphRtl(para);
    const lines = wrap(para, m.width, m.size, fonts, rtl);
    lines.forEach((line, li) => {
      const { ps, widths, width } = lineLayout(line, rtl, m.size, fonts);
      // Justified: every line but a paragraph's last fills the width, the room shared by its spaces.
      const spaces = m.align === "justify" && li < lines.length - 1 ? ps.reduce((n, p) => n + (p.text.match(/ /g)?.length ?? 0), 0) : 0;
      const extra = spaces ? Math.max(0, m.width - width) / spaces : 0;
      const start = extra ? 0 : m.align === "center" ? (m.width - width) / 2 : (m.align !== "end") === rtl ? m.width - width : 0;
      let lx = Math.max(0, start);
      const ly = row * lh + m.size;
      const rotate = degrees(page.getRotation().angle);
      const draw = (text: string, p: Piece) => {
        const [x, y] = at(lx, ly);
        if (!text.trim()) return;
        text = shaperText(text, p.rtl);
        if (m.invisible) {
          page.drawText(text, { x, y, size: m.size, font: p.font, opacity: 0, rotate });
          return;
        }
        if (!p.fk) {
          page.drawText(text, { x, y, size: m.size, font: p.font, color: rgb(...m.color), rotate });
          return;
        }
        // The outlines carry the look; an invisible copy underneath keeps the words searchable.
        page.drawText(text, { x, y, size: m.size, font: p.font, opacity: 0, rotate });
        page.drawSvgPath(glyphPath(p.fk, text), { x, y, scale: m.size / p.fk.unitsPerEm, color: rgb(...m.color), rotate });
      };
      ps.forEach((p, i) => {
        if (!extra) {
          draw(p.text, p);
          lx += widths[i];
          return;
        }
        // Word by word in visual order (a right-to-left piece's words run right to left).
        const words = p.text.split(" ");
        if (p.rtl) words.reverse();
        const space = pieceWidth(p, " ", m.size) + extra;
        words.forEach((wd, k) => {
          draw(wd, p);
          lx += wd ? pieceWidth(p, wd, m.size) : 0;
          if (k < words.length - 1) lx += space;
        });
      });
      row++;
    });
  }
}

export async function writeMarks(input: Uint8Array, marks: Mark[], fonts: EditorFonts, opts: WriteOpts): Promise<Uint8Array> {
  const pdf = await loadPdf(input.slice());
  const ctx = pdf.context;
  const pages = pdf.getPages();
  const loaded = new Map<string, Promise<Fonts>>();
  const textFonts = (key: FaceKey | null = null): Promise<Fonts> => {
    const pair = (key && fonts.faces?.[key]) || fonts;
    const k = pair === fonts ? "base" : key!;
    let p = loaded.get(k);
    // Naskh faces are drawn as outlines over the default fonts (subsetting breaks their glyphs).
    if (!p) loaded.set(k, (p = k.startsWith("naskh") ? textFonts(null).then((base) => outlineFonts(base, pair)) : embedFonts(pdf, pair)));
    return p;
  };

  // "Edit text": the page's own glyphs under each box made from them go first, before anything is drawn.
  const covers = new Map<number, Rect[]>();
  for (const m of marks) if (m.kind === "text" && m.cover?.length && pages[m.page]) covers.set(m.page, [...(covers.get(m.page) ?? []), ...m.cover]);
  for (const [i, areas] of covers) {
    try {
      removePageText(pdf, pages[i], areas);
    } catch {
      // A content stream we can't follow keeps its text; the cover still hides it.
    }
  }
  /** An embedded file and its file specification (for a FileAttachment comment). */
  const fileSpec = (name: string, bytes: Uint8Array) => {
    const ef = ctx.register(ctx.flateStream(bytes, { Type: "EmbeddedFile", Params: { Size: bytes.length } }));
    return ctx.register(ctx.obj({ Type: "Filespec", F: PDFString.of(name.replace(/[^\x20-\x7e]/g, "_")), UF: PDFHexString.fromText(name), EF: { F: ef, UF: ef } } as never));
  };
  const newFields: Parameters<typeof addFields>[1] = [];
  const isolated = new Set<number>();
  const prepare = (i: number) => {
    if (!isolated.has(i)) isolate(pdf, pages[i]);
    isolated.add(i);
  };

  // Annotations always sit over the page's content, where text boxes are drawn: a mark with a
  // text box drawn over it later goes into the content too, so the box stays on top.
  const underText = new Set(
    marks.filter((m, i) => m.kind !== "text" && m.kind !== "note" && marks.slice(i + 1).some((t) => t.kind === "text" && t.page === m.page && overlaps(markArea(t), markArea(m)))).map((m) => m.id),
  );

  for (const m of marks) {
    const page = pages[m.page];
    if (!page) continue;
    if (m.kind === "text") {
      prepare(m.page);
      // The original text it replaces, painted over in the paper's colour.
      for (const r of m.cover ?? []) page.drawRectangle({ x: r.x, y: r.y, width: r.w, height: r.h, color: rgb(...(m.paper ?? [1, 1, 1])) });
      drawTextBox(page, m, await textFonts(faceKey(m)));
      continue;
    }
    if (m.kind === "rect" && m.field) {
      // A new form field: made below, after the marks, as a real field (never flattened).
      const [x1, x2] = [Math.min(m.a[0], m.b[0]), Math.max(m.a[0], m.b[0])];
      const [y1, y2] = [Math.min(m.a[1], m.b[1]), Math.max(m.a[1], m.b[1])];
      newFields.push({ page, box: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, field: m.field });
      continue;
    }
    if (m.kind === "rect" && m.link) {
      // A link stays a link when the rest is flattened; it has no look of its own in the file.
      const target = "page" in m.link ? (pages[m.link.page] ? { Dest: [pages[m.link.page].ref, "Fit"] } : null) : m.link.url ? { A: { S: "URI", URI: PDFString.of(m.link.url) } } : null;
      if (!target) continue;
      const [x1, x2] = [Math.min(m.a[0], m.b[0]), Math.max(m.a[0], m.b[0])];
      const [y1, y2] = [Math.min(m.a[1], m.b[1]), Math.max(m.a[1], m.b[1])];
      page.node.addAnnot(ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [x1, y1, x2, y2], Border: [0, 0, 0], F: 4, NM: PDFString.of(m.id), ...target } as never)));
      continue;
    }
    const { subtype, ap, entries } = describe(m);
    const resources: Record<string, unknown> = { ...(ap.resources ?? {}) };
    if (m.kind === "image") {
      const img = m.fmt === "png" ? await pdf.embedPng(m.bytes) : await pdf.embedJpg(m.bytes);
      resources.XObject = { Im0: img.ref };
    }
    // Compressed: a page of pen strokes is thousands of numbers.
    const form = ctx.register(
      ctx.flateStream(ap.content, { Type: "XObject", Subtype: "Form", BBox: ap.bbox, Resources: ctx.obj(resources as never) }),
    );
    if (m.kind === "image" && m.behind) {
      // Under the page's own words: drawn before the page's content.
      prepare(m.page);
      const name = page.node.newXObject("Fm", form);
      const first = ctx.register(ctx.stream(`q ${name.toString()} Do Q`));
      const raw = page.node.get(PDFName.of("Contents"));
      const arr = raw && ctx.lookup(raw);
      if (arr instanceof PDFArray) arr.insert(0, first);
      else page.node.set(PDFName.of("Contents"), ctx.obj(raw ? [first, raw] : [first]));
      continue;
    }
    if ((opts.flatten || underText.has(m.id)) && m.kind !== "note") {
      prepare(m.page);
      const name = page.node.newXObject("Fm", form);
      page.pushOperators(pushGraphicsState(), drawObject(name), popGraphicsState());
      continue;
    }
    const annot = ctx.obj({
      Type: "Annot",
      Subtype: subtype,
      Rect: ap.bbox,
      // A note's icon is printed, and stays upright and the same size however the page is turned or
      // zoomed (no zoom 8, no rotate 16), as Acrobat writes its own.
      F: subtype === "Text" || subtype === "FileAttachment" ? 28 : 4,
      NM: PDFString.of(m.id),
      M: PDFString.fromDate(new Date(m.date ?? Date.now())),
      ...(m.author ? { T: PDFHexString.fromText(m.author) } : {}),
      ...("color" in m ? { C: [...m.color] } : {}),
      ...("color" in m && opts.colorNames?.[hexOf(m.color)] ? { Subj: PDFHexString.fromText(opts.colorNames[hexOf(m.color)]) } : {}),
      AP: { N: form },
      ...(entries as object),
      ...(m.kind === "note" && m.file ? { FS: fileSpec(m.file.name, m.file.bytes) } : {}),
    } as never);
    const ref = ctx.register(annot);
    page.node.addAnnot(ref);
    if (m.kind === "strike" && m.replace !== undefined && !opts.flatten && !underText.has(m.id)) {
      // Replace text, as Acrobat writes it: a caret holding the new words, and the strike-out
      // grouped under it (/IRT to the caret, /RT /Group), so other readers show one comment.
      const [a, tip, b] = caretPts(replaceCaretAt(m), Math.max(5, Math.min(9, m.rects[m.rects.length - 1].h * 0.6)));
      const caretAp = ctx.register(
        ctx.stream(`${col(m.color)} RG 1.2 w 1 J 1 j ${f(a[0])} ${f(a[1])} m ${f(tip[0])} ${f(tip[1])} l ${f(b[0])} ${f(b[1])} l S`, { Type: "XObject", Subtype: "Form", BBox: [a[0] - 1, a[1] - 1, b[0] + 1, tip[1] + 1], Resources: ctx.obj({}) }),
      );
      const caret = ctx.register(
        ctx.obj({ Type: "Annot", Subtype: "Caret", Rect: [a[0] - 1, a[1] - 1, b[0] + 1, tip[1] + 1], F: 4, NM: PDFString.of(newId()), M: PDFString.fromDate(new Date()), C: [...m.color], AP: { N: caretAp }, RD: [0, 0, 0, 0], Contents: PDFHexString.fromText(m.replace) } as never),
      );
      page.node.addAnnot(caret);
      (annot as unknown as PDFDict).set(PDFName.of("IRT"), caret);
      (annot as unknown as PDFDict).set(PDFName.of("RT"), PDFName.of("Group"));
    }
    if (m.kind === "note" || isMarkup(m)) {
      // Replies and the review state are notes "in reply to" this one, as Acrobat writes them.
      const thread = (extra: Record<string, unknown>) =>
        page.node.addAnnot(ctx.register(ctx.obj({ Type: "Annot", Subtype: "Text", Rect: ap.bbox, IRT: ref, NM: PDFString.of(newId()), Name: "Comment", Open: false, ...extra } as never)));
      for (const r of m.replies ?? [])
        thread({ F: 4, RT: "R", Contents: PDFHexString.fromText(r.text), ...(r.date ? { M: PDFString.fromDate(new Date(r.date)) } : {}), ...(r.author ? { T: PDFHexString.fromText(r.author) } : {}) });
      // Hidden (2), printed (4), no zoom (8), no rotate (16): a state carries no icon of its own.
      if (m.status) thread({ F: 30, StateModel: PDFString.of("Review"), State: PDFString.of(STATE_NAMES[m.status]), Contents: PDFHexString.fromText(STATE_NAMES[m.status]) });
    }
  }
  if (newFields.length) addFields(pdf, newFields);
  return pdf.save({ useObjectStreams: true });
}

