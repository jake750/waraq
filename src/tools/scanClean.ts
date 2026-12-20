// Cleaning up scanned pages: each page is drawn as pixels, straightened (the tilt is found from
// how sharply the dark rows line up), its contrast stretched so the paper turns white and the ink
// dark, and kept in colour, grey, or black and white (1 bit a pixel, very small files).
// The pixel work is plain JS on arrays, so it is tested here without a browser.

import { PDFDocument, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState } from "pdf-lib";

export type ScanMode = "color" | "gray" | "bw";
export type Pixels = { rgba: Uint8ClampedArray; w: number; h: number };
/** A finished page: JPEG for colour and grey (made by the browser), packed bits for black and white. */
export type CleanPage = { kind: "jpeg"; bytes: Uint8Array; w: number; h: number } | { kind: "bits"; bits: Uint8Array; w: number; h: number };

/** Brightness of each pixel (0 black .. 255 white). */
export function grayOf({ rgba, w, h }: Pixels): Uint8Array {
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  return g;
}

/** Otsu's threshold: the brightness that best splits ink (at or below it) from paper (above it). */
export function otsu(g: Uint8Array): number {
  const hist = new Float64Array(256);
  for (const v of g) hist[v]++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}

/**
 * The tilt of the text in degrees (positive: lines run down to the right), found by trying small
 * turns of the ink on a shrunk copy and keeping the one whose rows are most uneven (lines of text
 * between clean gaps). 0 when there is too little ink to tell.
 */
export function estimateSkew(g: Uint8Array, w: number, h: number, maxDeg = 6, step = 0.2): number {
  // Ink points on a copy at most ~600 px wide.
  const k = Math.max(1, Math.floor(w / 600));
  const thr = otsu(g);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < h; y += k)
    for (let x = 0; x < w; x += k)
      if (g[y * w + x] <= thr) {
        xs.push(x / k);
        ys.push(y / k);
      }
  if (xs.length < 200 || xs.length > (w * h) / (k * k) / 2) return 0;
  const rows = Math.ceil(h / k) + Math.ceil(w / k);
  const score = (deg: number) => {
    const t = Math.tan((deg * Math.PI) / 180);
    const hist = new Float64Array(rows * 2);
    for (let i = 0; i < xs.length; i++) {
      const r = Math.round(ys[i] - xs[i] * t) + rows;
      if (r >= 0 && r < hist.length) hist[r]++;
    }
    let s = 0;
    for (let i = 1; i < hist.length; i++) s += (hist[i] - hist[i - 1]) ** 2;
    return s;
  };
  let best = 0;
  let bestScore = score(0);
  for (let d = -maxDeg; d <= maxDeg + 1e-9; d += step) {
    const s = score(d);
    if (s > bestScore * 1.0001) {
      bestScore = s;
      best = d;
    }
  }
  return Math.round(best * 100) / 100;
}

/** Turns a grey picture by `deg` around its centre (same size, corners filled white). */
export function rotateGray(g: Uint8Array, w: number, h: number, deg: number): Uint8Array {
  if (!deg) return g;
  const out = new Uint8Array(w * h).fill(255);
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [cx, cy] = [w / 2, h / 2];
  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      // Where this pixel comes from in the tilted page.
      const sx = Math.round(cx + dx * c - dy * s);
      const sy = Math.round(cy + dx * s + dy * c);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) out[y * w + x] = g[sy * w + sx];
    }
  }
  return out;
}

/** The same for colour pixels. */
export function rotateRgba({ rgba, w, h }: Pixels, deg: number): Pixels {
  if (!deg) return { rgba, w, h };
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [cx, cy] = [w / 2, h / 2];
  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const sx = Math.round(cx + dx * c - dy * s);
      const sy = Math.round(cy + dx * s + dy * c);
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
        const [o, i] = [(y * w + x) * 4, (sy * w + sx) * 4];
        out[o] = rgba[i];
        out[o + 1] = rgba[i + 1];
        out[o + 2] = rgba[i + 2];
      }
    }
  }
  return { rgba: out, w, h };
}

/** Levels: what the darkest ink and the paper map from, so they become black and white. */
export function levelsOf(g: Uint8Array): [number, number] {
  const hist = new Uint32Array(256);
  for (const v of g) hist[v]++;
  const at = (q: number) => {
    let n = 0;
    for (let i = 0; i < 256; i++) if ((n += hist[i]) >= g.length * q) return i;
    return 255;
  };
  // The paper is the brightest common tone; a little below it is already white.
  const lo = at(0.01);
  const hi = Math.max(lo + 32, at(0.5) - 8);
  return [lo, Math.min(255, hi)];
}

export const stretch = (v: number, lo: number, hi: number) => Math.max(0, Math.min(255, Math.round(((v - lo) * 255) / (hi - lo))));

/** Black-and-white pixels (above `thr` is white) packed 8 to a byte, rows padded to a byte (1 = white, as DeviceGray reads it). */
export function packBits(g: Uint8Array, w: number, h: number, thr: number): Uint8Array {
  const row = Math.ceil(w / 8);
  const out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (g[y * w + x] > thr) out[y * row + (x >> 3)] |= 0x80 >> (x & 7);
  return out;
}

/**
 * A page with next to no ink once the outer edges are left out (a scanner's blank side, a separator
 * sheet): under 0.15% of its pixels dark. `g` has had its levels stretched (paper white).
 */
export function isBlank(g: Uint8Array, w: number, h: number): boolean {
  const [mx, my] = [Math.floor(w * 0.06), Math.floor(h * 0.06)];
  let ink = 0;
  let all = 0;
  for (let y = my; y < h - my; y += 2)
    for (let x = mx; x < w - mx; x += 2) {
      all++;
      if (g[y * w + x] < 128) ink++;
    }
  return all > 0 && ink / all < 0.0015;
}

/**
 * Turns white the dark areas that touch the picture's edge and stay near it: the black bands a
 * scanner leaves round the paper, and a book's dark gutter. Text inside the page is never reached.
 * Returns how many pixels changed. Works in place on stretched grey pixels.
 */
export function clearEdges(g: Uint8Array, w: number, h: number, dark = 90, band = 0.1): number {
  const [bx, by] = [Math.max(2, Math.floor(w * band)), Math.max(2, Math.floor(h * band))];
  const inBand = (x: number, y: number) => x < bx || x >= w - bx || y < by || y >= h - by;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const i = y * w + x;
    if (!seen[i] && g[i] < dark) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  let n = 0;
  while (stack.length) {
    const i = stack.pop()!;
    const [x, y] = [i % w, (i / w) | 0];
    if (!inBand(x, y)) continue;
    g[i] = 255;
    n++;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return n;
}

/** `edges`: clear dark scanner edges (`clearEdges`). */
export type CleanOpts = { mode: ScanMode; straighten: boolean; edges?: boolean };

/** One page cleaned. `jpeg` turns pixels into a JPEG (the browser's canvas). `blank`: it has next to no ink. */
export async function cleanPage(px: Pixels, opts: CleanOpts, jpeg: (p: Pixels) => Promise<Uint8Array>): Promise<CleanPage & { skew: number; blank: boolean }> {
  const { w, h } = px;
  let g = grayOf(px);
  const skew = opts.straighten ? estimateSkew(g, w, h) : 0;
  if (opts.mode === "color") {
    const turned = rotateRgba(px, skew);
    const tg = skew ? grayOf(turned) : g;
    const [lo, hi] = levelsOf(tg);
    const d = turned.rgba;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = stretch(d[i], lo, hi);
      d[i + 1] = stretch(d[i + 1], lo, hi);
      d[i + 2] = stretch(d[i + 2], lo, hi);
    }
    const sg = tg.map((v) => stretch(v, lo, hi));
    if (opts.edges) {
      const before = sg.slice();
      clearEdges(sg, w, h);
      for (let i = 0; i < sg.length; i++) if (sg[i] !== before[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    }
    return { kind: "jpeg", bytes: await jpeg(turned), w, h, skew, blank: isBlank(sg, w, h) };
  }
  g = rotateGray(g, w, h, skew);
  const [lo, hi] = levelsOf(g);
  for (let i = 0; i < g.length; i++) g[i] = stretch(g[i], lo, hi);
  if (opts.edges) clearEdges(g, w, h);
  const blank = isBlank(g, w, h);
  if (opts.mode === "bw") return { kind: "bits", bits: packBits(g, w, h, otsu(g)), w, h, skew, blank };
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < g.length; i++) {
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g[i];
    rgba[i * 4 + 3] = 255;
  }
  return { kind: "jpeg", bytes: await jpeg({ rgba, w, h }), w, h, skew, blank };
}

/** A PDF of cleaned pages, each the size (in points) it had. */
export async function cleanedPdf(pages: { page: CleanPage; size: [number, number] }[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const { page, size } of pages) {
    const p = pdf.addPage(size);
    if (page.kind === "jpeg") {
      const img = await pdf.embedJpg(page.bytes);
      p.drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] });
      continue;
    }
    const stream = pdf.context.flateStream(page.bits, {
      Type: "XObject",
      Subtype: "Image",
      Width: page.w,
      Height: page.h,
      ColorSpace: "DeviceGray",
      BitsPerComponent: 1,
    });
    const ref = pdf.context.register(stream);
    const name = p.node.newXObject("Scan", ref);
    p.pushOperators(pushGraphicsState(), concatTransformationMatrix(size[0], 0, 0, size[1], 0, 0), drawObject(name), popGraphicsState());
  }
  return pdf.save({ useObjectStreams: true });
}
