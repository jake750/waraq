// A watermark over every page, and a header and footer on every page.
// The watermark is the text drawn by the browser into a picture (any script, shaped exactly as
// shown) and laid across each page, faint. Headers and footers are real text, set like the
// editor's text boxes (shaped Arabic, searchable), with {n} and {total} for page numbers.

import { PDFArray, PDFName, degrees, type PDFDocument, type PDFPage } from "pdf-lib";
import { detectRtl } from "../text/arabic";
import { loadPdf } from "./pages";
import { isolate, writeMarks } from "../editor/write";
import { editorFonts } from "../editor/fonts";
import { newId, type Mark, type Pt, type Rgb } from "../editor/marks";

type Box = { x: number; y: number; width: number; height: number };

/** A point given from the displayed page's top-left (y down) in PDF user space, for a page turned by `rot`. */
export function displayedToUser(box: Box, rot: number, dx: number, dy: number): Pt {
  const { x, y, width: w, height: h } = box;
  switch (((rot % 360) + 360) % 360) {
    case 90:
      return [x + dy, y + dx];
    case 180:
      return [x + w - dx, y + dy];
    case 270:
      return [x + w - dy, y + h - dx];
    default:
      return [x + dx, y + h - dy];
  }
}

/** Western digits as Arabic-Indic ones (١٢٣). */
export const arabicDigits = (s: string) => s.replace(/[0-9]/g, (d) => String.fromCharCode(0x660 + Number(d)));

/** What a header can name besides the page: the date and the file's name. */
export type TokenExtra = { date?: string; file?: string; digits?: "latin" | "arabic" };

/**
 * `text` with {n} (this page's number), {total} (the page count), {date} and {file} filled in.
 * With Arabic digits only the numbers that were filled in change; digits typed by hand stay.
 */
export function fillTokens(text: string, n: number, total: number, extra: TokenExtra = {}): string {
  const num = (v: number) => (extra.digits === "arabic" ? arabicDigits(String(v)) : String(v));
  return text
    .replace(/\{n\}/g, num(n))
    .replace(/\{total\}/g, num(total))
    .replace(/\{date\}/g, extra.date ?? "")
    .replace(/\{file\}/g, extra.file ?? "");
}

/** `outer`: the outside edge of a bound book (right on odd pages, left on even). `only`: 0-based pages that get them. */
export type HeaderFooter = { header: string; footer: string; align: "start" | "center" | "end" | "outer"; size: number; skipFirst: boolean; only?: number[] } & TokenExtra;
const GREY: Rgb = [0.25, 0.25, 0.28];
const LH = 1.45;

/** The header and footer of every page, as text boxes on the displayed page's top and bottom margins. */
export function headerFooterMarks(pages: { box: Box; rot: number }[], o: HeaderFooter): Mark[] {
  const out: Mark[] = [];
  const only = o.only && new Set(o.only);
  pages.forEach(({ box, rot }, i) => {
    if ((o.skipFirst && i === 0) || (only && !only.has(i))) return;
    const turned = rot % 180 !== 0;
    const [w, h] = turned ? [box.height, box.width] : [box.width, box.height];
    const margin = Math.max(18, Math.min(40, Math.min(w, h) * 0.045));
    const add = (text: string, top: number) => {
      const t = fillTokens(text, i + 1, pages.length, o).trim();
      if (!t) return;
      // The outer edge is a side of the paper: the text's own direction decides which of start or end that is.
      const rtl = detectRtl(t);
      const right = (i + 1) % 2 === 1;
      const align = o.align === "outer" ? (right === rtl ? "start" : "end") : o.align;
      out.push({ id: newId(), page: i, kind: "text", at: displayedToUser(box, rot, margin, top), width: w - margin * 2, text: t, size: o.size, color: GREY, align, lh: LH, dir: rtl ? "rtl" : "ltr" });
    };
    add(o.header, margin * 0.6);
    add(o.footer, h - margin * 0.6 - o.size * LH);
  });
  return out;
}

/** Adds the header and footer to every page (as page content, like a flattened text box). */
export async function addHeaderFooter(bytes: Uint8Array, o: HeaderFooter): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const pages = doc.getPages().map((p) => ({ box: p.getCropBox(), rot: p.getRotation().angle }));
  const marks = headerFooterMarks(pages, o);
  return writeMarks(bytes, marks, await editorFonts(), { flatten: true });
}

export type WatermarkImage = { bytes: Uint8Array; w: number; h: number };
/**
 * `tile`: repeated across the page (harder to crop away); `behind`: under the page's own content,
 * so text over it stays crisp; `scale`: size against the usual (1); `only`: 0-based pages to mark.
 */
export type WatermarkOpts = { opacity: number; diagonal: boolean; tile?: boolean; behind?: boolean; scale?: number; only?: number[] };

/**
 * Centres of a tiled watermark over a `w`×`h` page whose words are turned `angle` degrees: a
 * staggered grid `along` apart in the words' direction and `across` apart between rows, turned
 * about the page's middle. Only centres near enough to the page to show are kept.
 */
export function tileAlong(w: number, h: number, angle: number, along: number, across: number): Pt[] {
  const a = (angle * Math.PI) / 180;
  const d = Math.hypot(w, h) + along;
  const keep = Math.max(along, across) / 2;
  return tileCentres(d, d, along, across)
    .map(([u, v]): Pt => {
      const x = u - d / 2;
      const y = v - d / 2;
      return [w / 2 + x * Math.cos(a) - y * Math.sin(a), h / 2 + x * Math.sin(a) + y * Math.cos(a)];
    })
    .filter(([x, y]) => x > -keep && x < w + keep && y > -keep && y < h + keep);
}

/** Centres of a tiled watermark over a `w`×`h` page: rows `step` apart, every other row shifted half a step. */
export function tileCentres(w: number, h: number, stepX: number, stepY: number): Pt[] {
  const out: Pt[] = [];
  if (stepX <= 0 || stepY <= 0) return out;
  for (let row = 0, y = stepY / 2; y < h + stepY / 2 && row < 60; row++, y += stepY)
    for (let x = row % 2 ? 0 : stepX / 2; x < w + stepX / 2 && out.length < 400; x += stepX) out.push([x, y]);
  return out;
}

/**
 * Where a picture `w`×`h` goes so its middle sits at `c`, turned `angle` degrees (counter-
 * clockwise, about its bottom-left corner as pdf-lib turns pictures).
 */
export function centredAt(c: Pt, w: number, h: number, angle: number): Pt {
  const a = (angle * Math.PI) / 180;
  const ox = (w / 2) * Math.cos(a) - (h / 2) * Math.sin(a);
  const oy = (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a);
  return [c[0] - ox, c[1] - oy];
}

/** Lays the watermark picture across the middle of every page, faint, upright on the displayed page. */
export async function watermarkPdf(bytes: Uint8Array, img: WatermarkImage, o: WatermarkOpts): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const png = await doc.embedPng(img.bytes);
  const only = o.only && new Set(o.only);
  for (const [i, page] of doc.getPages().entries()) {
    if (only && !only.has(i)) continue;
    const box = page.getCropBox();
    const rot = page.getRotation().angle;
    const turned = rot % 180 !== 0;
    const [w, h] = turned ? [box.height, box.width] : [box.width, box.height];
    // Across the page: corner to corner when diagonal, most of the width when straight.
    const angleOnPage = o.diagonal ? Math.atan2(h, w) * (180 / Math.PI) : 0;
    const scale = Math.min(2, Math.max(0.3, o.scale ?? 1));
    const reach = (o.diagonal ? Math.hypot(w, h) * 0.7 : w * 0.8) * (o.tile ? 0.4 : 1) * scale;
    const width = Math.min(reach, (img.w / img.h) * (h * 0.4) * scale);
    const height = width * (img.h / img.w);
    const angle = angleOnPage + rot;
    // A tile pattern is laid out along the words (rows in their own direction, a gap after each
    // word, staggered), so long words never run into each other, then turned onto the page.
    const centres: Pt[] = o.tile
      ? tileAlong(box.width, box.height, angle, width * 1.35, height * 1.5).map(([cx, cy]) => [box.x + cx, box.y + cy])
      : [[box.x + box.width / 2, box.y + box.height / 2]];
    isolate(doc, page);
    for (const c of centres) {
      const [x, y] = centredAt(c, width, height, angle);
      page.drawImage(png, { x, y, width, height, rotate: degrees(angle), opacity: o.opacity });
    }
    if (o.behind) sendLastToBack(doc, page);
  }
  return doc.save();
}

/**
 * Moves the content stream drawn last (pdf-lib adds one per page for what it draws) to the front, so
 * it is painted first, under the page. It saves and restores the graphics state itself (q … Q).
 */
function sendLastToBack(doc: PDFDocument, page: PDFPage) {
  const arr = doc.context.lookup(page.node.get(PDFName.of("Contents")));
  if (!(arr instanceof PDFArray) || arr.size() < 2) return;
  const last = arr.get(arr.size() - 1);
  arr.remove(arr.size() - 1);
  arr.insert(0, last);
}

/** The watermark text as a transparent picture, drawn by the browser so any script is shaped right. */
export async function renderWatermark(text: string, color: string): Promise<WatermarkImage> {
  const family = `"IBM Plex Sans Arabic", system-ui, sans-serif`;
  const font = `700 160px ${family}`;
  await document.fonts?.load(font, text).catch(() => {});
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = font;
  const tw = Math.ceil(ctx.measureText(text).width);
  c.width = Math.max(1, tw + 40);
  c.height = 220;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = /[֐-ࣿ]/.test(text) ? "rtl" : "ltr";
  ctx.fillText(text, c.width / 2, c.height / 2);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("encode"))), "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}
