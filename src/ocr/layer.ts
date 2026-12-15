// The text OCR found, as invisible text boxes over the picture of it: a scanned page looks the
// same, but its words can be searched, selected and copied. Pure, so it is tested in Node.

import { newId, type Mark } from "../editor/marks";
import { displayedToUser } from "../tools/watermark";

/** A line of text found on a page rendered `scale` times its displayed size, in pixels. */
export type OcrLine = { text: string; x0: number; y0: number; x1: number; y1: number };
type Box = { x: number; y: number; width: number; height: number };

const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;

/**
 * Invisible text boxes for the lines found on page `page` (crop box `box`, turned `rot`).
 * Each starts where its line starts (the right edge for Arabic) at about the line's height, and is
 * wide enough not to wrap, so its words land on the picture of them.
 */
export function ocrMarks(page: number, box: Box, rot: number, scale: number, lines: OcrLine[]): Mark[] {
  const out: Mark[] = [];
  for (const l of lines) {
    const text = l.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const [x0, y0, x1, y1] = [l.x0 / scale, l.y0 / scale, l.x1 / scale, l.y1 / scale];
    const h = y1 - y0;
    if (h <= 0 || x1 <= x0) continue;
    const rtl = RTL.test(text);
    const width = (x1 - x0) * 1.6 + 40;
    const size = Math.max(2, h * 0.72);
    const left = rtl ? x1 - width : x0;
    out.push({
      id: newId(),
      page,
      kind: "text",
      at: displayedToUser(box, rot, left, y0 + (h - size * 1.05) / 2),
      width,
      text,
      size,
      color: [0, 0, 0],
      align: "start",
      lh: 1.05,
      dir: rtl ? "rtl" : "ltr",
      invisible: true,
    });
  }
  return out;
}
