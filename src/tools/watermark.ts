// A watermark over every page, and a header and footer on every page.
// The watermark is the text drawn by the browser into a picture (any script, shaped exactly as
// shown) and laid across each page, faint. Headers and footers are real text, set like the
// editor's text boxes (shaped Arabic, searchable), with {n} and {total} for page numbers.

import { degrees } from "pdf-lib";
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

/** `text` with {n} (this page's number) and {total} (the page count) filled in. */
export const fillTokens = (text: string, n: number, total: number) => text.replace(/\{n\}/g, String(n)).replace(/\{total\}/g, String(total));

export type HeaderFooter = { header: string; footer: string; align: "start" | "center" | "end"; size: number; skipFirst: boolean };
const GREY: Rgb = [0.25, 0.25, 0.28];
const LH = 1.45;

/** The header and footer of every page, as text boxes on the displayed page's top and bottom margins. */
export function headerFooterMarks(pages: { box: Box; rot: number }[], o: HeaderFooter): Mark[] {
  const out: Mark[] = [];
  pages.forEach(({ box, rot }, i) => {
    if (o.skipFirst && i === 0) return;
    const turned = rot % 180 !== 0;
    const [w, h] = turned ? [box.height, box.width] : [box.width, box.height];
    const margin = Math.max(18, Math.min(40, Math.min(w, h) * 0.045));
    const add = (text: string, top: number) => {
      const t = fillTokens(text, i + 1, pages.length).trim();
      if (!t) return;
      out.push({ id: newId(), page: i, kind: "text", at: displayedToUser(box, rot, margin, top), width: w - margin * 2, text: t, size: o.size, color: GREY, align: o.align, lh: LH });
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
export type WatermarkOpts = { opacity: number; diagonal: boolean };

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
  for (const page of doc.getPages()) {
    const box = page.getCropBox();
    const rot = page.getRotation().angle;
    const turned = rot % 180 !== 0;
    const [w, h] = turned ? [box.height, box.width] : [box.width, box.height];
    // Across the page: corner to corner when diagonal, most of the width when straight.
    const angleOnPage = o.diagonal ? Math.atan2(h, w) * (180 / Math.PI) : 0;
    const reach = o.diagonal ? Math.hypot(w, h) * 0.7 : w * 0.8;
    const width = Math.min(reach, (img.w / img.h) * (h * 0.4));
    const height = width * (img.h / img.w);
    const angle = angleOnPage + rot;
    const [x, y] = centredAt([box.x + box.width / 2, box.y + box.height / 2], width, height, angle);
    isolate(doc, page);
    page.drawImage(png, { x, y, width, height, rotate: degrees(angle), opacity: o.opacity });
  }
  return doc.save();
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
