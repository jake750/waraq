// Cropping pages: their visible area (CropBox) is made smaller, the page content stays in the
// file. Margins are fractions of the displayed page (what the reader shows, turned pages
// included): even margins on every page, or each page's own empty margins found from its pixels.

import { loadPdf } from "./pages";

/** Fractions (0..1) of the displayed page to take off each edge. */
export type Margins = { top: number; right: number; bottom: number; left: number };
type Box = { x: number; y: number; width: number; height: number };

export const NO_MARGINS: Margins = { top: 0, right: 0, bottom: 0, left: 0 };

/** The part of `box` that stays when `m` is taken off the displayed page turned by `rot`. */
export function cropRect(box: Box, rot: number, m: Margins): Box {
  // The displayed edges as edges of the page in user space.
  const r = ((rot % 360) + 360) % 360;
  const [bottom, right, top, left] =
    r === 90 ? [m.left, m.bottom, m.right, m.top] : r === 180 ? [m.top, m.left, m.bottom, m.right] : r === 270 ? [m.right, m.top, m.left, m.bottom] : [m.bottom, m.right, m.top, m.left];
  const x = box.x + box.width * left;
  const y = box.y + box.height * bottom;
  return { x, y, width: box.width * Math.max(0.05, 1 - left - right), height: box.height * Math.max(0.05, 1 - top - bottom) };
}

/**
 * The empty margins of a rendered page (RGBA pixels, `w`×`h`): how far in from each edge the first
 * pixel that isn't paper sits, less a little padding. A blank page keeps all of itself.
 */
export function emptyMargins(px: Uint8ClampedArray, w: number, h: number, pad = 0.02): Margins {
  // The paper is the colour in the corners (most pages: white; scans: a grey or cream).
  const at = (x: number, y: number) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const paper = [0, 1, 2].map((c) => corners.reduce((s, i) => s + px[i + c], 0) / 4);
  const ink = (i: number) => Math.abs(px[i] - paper[0]) + Math.abs(px[i + 1] - paper[1]) + Math.abs(px[i + 2] - paper[2]) > 60;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (ink(at(x, y))) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return NO_MARGINS;
  const f = (v: number) => Math.max(0, v - pad);
  return { top: f(y0 / h), right: f((w - 1 - x1) / w), bottom: f((h - 1 - y1) / h), left: f(x0 / w) };
}

/**
 * One crop for every page that keeps everything on all of them: each side's smallest margin.
 * Pages then stay one size, as a book's do (each page cropped alone would come out a different size).
 */
export function sameMargins(list: Margins[]): Margins {
  if (!list.length) return NO_MARGINS;
  const side = (k: keyof Margins) => Math.min(...list.map((m) => m[k]));
  return { top: side("top"), right: side("right"), bottom: side("bottom"), left: side("left") };
}

/** Crops page `i` by `margins(i)` (null leaves a page as it is). */
export async function cropPdf(bytes: Uint8Array, margins: (i: number) => Margins | null): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  doc.getPages().forEach((page, i) => {
    const m = margins(i);
    if (!m) return;
    const r = cropRect(page.getCropBox(), page.getRotation().angle, m);
    page.setCropBox(r.x, r.y, r.width, r.height);
  });
  return doc.save();
}
