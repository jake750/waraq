// Finding the sheet of paper in a photo and pulling it flat: plain arithmetic on pixels, on the
// device, with no outside service. The corners found are a first guess the user can drag.

import { grayOf, otsu, type Pixels } from "../tools/scanClean";

export type P = [number, number];
/** Corners in order: top left, top right, bottom right, bottom left. */
export type Quad = [P, P, P, P];

export const wholeQuad = (w: number, h: number): Quad => [[0, 0], [w, 0], [w, h], [0, h]];

/** The picture made `k` times smaller by averaging (k whole). */
function shrink(g: Uint8Array, w: number, h: number, k: number): { g: Uint8Array; w: number; h: number } {
  const [W, H] = [Math.floor(w / k), Math.floor(h / k)];
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += g[(y * k + j) * w + x * k + i];
      out[y * W + x] = s / (k * k);
    }
  return { g: out, w: W, h: H };
}

const area = (q: P[]) => Math.abs(q.reduce((s, [x, y], i) => s + x * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * y, 0)) / 2;

/** Each corner inside, and every turn the same way: a sheet seen at an angle is always convex. */
export function isConvex(q: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-6 || (sign && Math.sign(z) !== sign)) return false;
    sign = Math.sign(z);
  }
  return true;
}

/**
 * The sheet's corners: the biggest bright patch on a darker table, or null when nothing in the
 * photo looks like one (then the whole photo is offered).
 */
export function findPaper(px: Pixels): Quad | null {
  const k = Math.max(1, Math.round(Math.max(px.w, px.h) / 320));
  const { g, w, h } = shrink(grayOf(px), px.w, px.h, k);
  const thr = otsu(g);
  // Bright patches, joined side to side; text inside the sheet only makes holes in it.
  const label = new Int32Array(w * h);
  let best = { n: 0, id: 0 };
  let id = 0;
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (label[s] || g[s] <= thr) continue;
    id++;
    let n = 0;
    stack.push(s);
    label[s] = id;
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const x = p % w;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q < 0 || q >= w * h || label[q] || g[q] <= thr) continue;
        label[q] = id;
        stack.push(q);
      }
    }
    if (n > best.n) best = { n, id };
  }
  if (best.n < w * h * 0.12) return null;
  // Its furthest points along the two diagonals are the corners.
  const ends = [Infinity, -Infinity, -Infinity, Infinity];
  const q: Quad = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (let p = 0; p < w * h; p++) {
    if (label[p] !== best.id) continue;
    const [x, y] = [p % w, Math.floor(p / w)];
    if (x + y < ends[0]) [ends[0], q[0]] = [x + y, [x, y]];
    if (x - y > ends[1]) [ends[1], q[1]] = [x - y, [x + 1, y]];
    if (x + y > ends[2]) [ends[2], q[2]] = [x + y, [x + 1, y + 1]];
    if (x - y < ends[3]) [ends[3], q[3]] = [x - y, [x, y + 1]];
  }
  const a = area(q);
  // The patch must fill its corners (a bright L or a glare streak does not), and the photo must
  // hold something besides the sheet.
  if (!isConvex(q) || a < w * h * 0.15 || best.n < a * 0.62 || a > w * h * 0.985) return null;
  return q.map(([x, y]): P => [Math.min(px.w, x * k), Math.min(px.h, y * k)]) as Quad;
}

/** The sheet's own size, from its longer opposite sides, kept under `max`. */
export function flatSize(q: Quad, max = 2400): [number, number] {
  const d = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [w, h] = [Math.max(d(q[0], q[1]), d(q[3], q[2])), Math.max(d(q[0], q[3]), d(q[1], q[2]))];
  const k = Math.min(1, max / Math.max(w, h));
  return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))];
}

/** The projective map taking the rectangle w × h onto the quad, as nine numbers. */
export function homography(q: Quad, w: number, h: number): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const i = (dx1 * dy3 - dx3 * dy1) / det;
  return [(x1 - x0 + g * x1) / w, (x3 - x0 + i * x3) / h, x0, (y1 - y0 + g * y1) / w, (y3 - y0 + i * y3) / h, y0, g / w, i / h, 1];
}

/** The sheet pulled flat into w × h pixels (bilinear). */
export function flatten(px: Pixels, q: Quad, w: number, h: number): Pixels {
  const m = homography(q, w, h);
  const out = new Uint8ClampedArray(w * h * 4);
  const s = px.rgba;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = m[6] * (x + 0.5) + m[7] * (y + 0.5) + 1;
      const u = Math.max(0, Math.min(px.w - 1.001, (m[0] * (x + 0.5) + m[1] * (y + 0.5) + m[2]) / d - 0.5));
      const v = Math.max(0, Math.min(px.h - 1.001, (m[3] * (x + 0.5) + m[4] * (y + 0.5) + m[5]) / d - 0.5));
      const [ix, iy] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [u - ix, v - iy];
      const a = (iy * px.w + ix) * 4;
      const b = a + px.w * 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (s[a + c] * (1 - fx) + s[a + 4 + c] * fx) * (1 - fy) + (s[b + c] * (1 - fx) + s[b + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  return { rgba: out, w, h };
}

/** A quarter turn to the right. */
export function turn(px: Pixels): Pixels {
  const out = new Uint8ClampedArray(px.rgba.length);
  const [src, dst] = [new Uint32Array(px.rgba.buffer, px.rgba.byteOffset, px.w * px.h), new Uint32Array(out.buffer)];
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) dst[x * px.h + (px.h - 1 - y)] = src[y * px.w + x];
  return { rgba: out, w: px.h, h: px.w };
}

export type Filter = "photo" | "clean" | "bw";
/**
 * Evens out the light: each part of the sheet is measured against the brightest paper around it, so
 * a shadow across the page goes and the paper turns white. "bw" keeps only ink and paper.
 */
export function enhance(px: Pixels, filter: Filter): Pixels {
  if (filter === "photo") return px;
  const { w, h } = px;
  const g = grayOf(px);
  // Paper brightness on a coarse grid: the upper tenth of each cell, smoothed with its neighbours.
  const cell = Math.max(8, Math.round(Math.max(w, h) / 40));
  const [cw, ch] = [Math.ceil(w / cell), Math.ceil(h / cell)];
  const raw = new Float32Array(cw * ch);
  const hist = new Uint32Array(256);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      hist.fill(0);
      let n = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y += 2) for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x += 2) {
        hist[g[y * w + x]]++;
        n++;
      }
      let left = n * 0.1;
      let v = 255;
      while (v > 0 && (left -= hist[v]) > 0) v--;
      raw[cy * cw + cx] = v;
    }
  const base = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      // A dark picture in the page is not a shadow: its cells take their level from the paper around.
      const near: number[] = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (cy + j >= 0 && cy + j < ch && cx + i >= 0 && cx + i < cw) near.push(raw[(cy + j) * cw + cx + i]);
      near.sort((a, b) => b - a);
      base[cy * cw + cx] = Math.max(60, near[Math.floor(near.length * 0.3)]);
    }
  const out = new Uint8ClampedArray(px.rgba.length);
  for (let y = 0; y < h; y++) {
    const fy = Math.max(0, Math.min(ch - 1.001, (y + 0.5) / cell - 0.5));
    const iy = Math.floor(fy);
    const ty = fy - iy;
    const iy2 = Math.min(ch - 1, iy + 1);
    for (let x = 0; x < w; x++) {
      const fx = Math.max(0, Math.min(cw - 1.001, (x + 0.5) / cell - 0.5));
      const ix = Math.floor(fx);
      const tx = fx - ix;
      const ix2 = Math.min(cw - 1, ix + 1);
      const b = (base[iy * cw + ix] * (1 - tx) + base[iy * cw + ix2] * tx) * (1 - ty) + (base[iy2 * cw + ix] * (1 - tx) + base[iy2 * cw + ix2] * tx) * ty;
      const o = (y * w + x) * 4;
      if (filter === "bw") {
        const v = g[y * w + x] < b * 0.72 ? 0 : 255;
        out[o] = out[o + 1] = out[o + 2] = v;
      } else
        for (let c = 0; c < 3; c++) {
          // Near the paper's brightness becomes white; the rest gets a little darker.
          const r = px.rgba[o + c] / b;
          out[o + c] = r > 0.93 ? 255 : 255 * Math.pow(r / 0.93, 1.35);
        }
      out[o + 3] = 255;
    }
  }
  return { rgba: out, w, h };
}
