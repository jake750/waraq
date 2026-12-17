// Page tones for a rendered page. Night: white paper turns near-black and black ink turns light,
// while coloured ink keeps its hue (dark blue becomes light blue). Sepia: paper turns cream and black
// ink soft brown, colours kept. Photos are put back (night: slightly dimmed, sepia: lightly warmed);
// scanned pages and white-background figures are recoloured like the page around them.

/**
 * How the page looks. Night: text brightness (0 dim, 1 normal, 2 bright) and an optional warm tint.
 * Sepia (`sepia: true`): `level` is the warmth (0 light, 1 medium, 2 deep); `warm` is ignored.
 * Secret ink (`sepia` and `secret`): the hidden tone, cream paper and burnt-brown ink (secretInk.ts).
 */
export type NightOptions = { level: 0 | 1 | 2; warm: boolean; sepia?: boolean; secret?: boolean; contrast?: boolean };
export const DEFAULT_NIGHT: NightOptions = { level: 1, warm: false };

/** Sepia paper and ink per warmth level (cream on soft brown, never pure black on white). */
const SEPIA_PAPER = [
  [250, 243, 228],
  [244, 232, 206],
  [232, 214, 180],
];
const SEPIA_INK = [
  [38, 30, 22],
  [48, 37, 26],
  [56, 41, 28],
];
/** Secret ink: lemon-juice writing brought out by heat, burnt brown on cream. */
const SECRET_PAPER = [247, 234, 204];
const SECRET_INK = [104, 50, 16];
/** Paper and ink of a sepia-family tone (sepia at its warmth, or the secret ink). */
/** High contrast (`sepia` and `contrast`): yellow ink on black paper, for low vision. */
const CONTRAST_PAPER = [0, 0, 0];
const CONTRAST_INK = [255, 214, 0];
const sepiaPair = (o: NightOptions): [number[], number[]] =>
  o.contrast ? [CONTRAST_PAPER, CONTRAST_INK] : o.secret ? [SECRET_PAPER, SECRET_INK] : [SEPIA_PAPER[o.level] ?? SEPIA_PAPER[1], SEPIA_INK[o.level] ?? SEPIA_INK[1]];
/** How strongly photos take the sepia paper colour (multiplied), so they sit in the page. */
const PHOTO_WARM = [0.35, 0.5, 0.65];

/** Darkest value the paper becomes. */
const PAPER = 18;
/** Brightest value ink becomes, per level: soft white by default, so text doesn't glare. */
const INK = [190, 226, 250];
/** Warm tint: blue and some green are held back (less blue light at night). */
const WARM = [1, 0.9, 0.72];
/** How much photos are darkened per level, so they don't glare out of a dark page. */
const PHOTO_DIM = [0.3, 0.14, 0];

/**
 * The paper and ink a tone gives a plain black-on-white page, as CSS colours: the same tables the
 * canvas goes through, so the previews in the page-colour menu match the page.
 */
export function toneColours(o: NightOptions | false): { paper: string; ink: string } {
  const rgb = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(", ")})`;
  if (!o) return { paper: rgb([255, 255, 255]), ink: rgb([20, 22, 29]) };
  if (o.sepia) {
    const [paper, ink] = sepiaPair(o);
    return { paper: rgb(paper), ink: rgb(ink) };
  }
  const tint = (v: number) => [0, 1, 2].map((c) => v * (o.warm ? WARM[c] : 1));
  return { paper: rgb(tint(PAPER)), ink: rgb(tint(INK[o.level] ?? INK[1])) };
}

const luts = new Map<string, Uint8ClampedArray[]>();
/** Per-channel tables: a flipped channel value (0..255) → the final value, squeezed into PAPER..INK. */
export function nightLut(o: NightOptions = DEFAULT_NIGHT): Uint8ClampedArray[] {
  const key = o.contrast ? "c" : o.secret ? "x" : o.sepia ? `s${o.level}` : `${o.level}${o.warm ? "w" : ""}`;
  let lut = luts.get(key);
  if (!lut) {
    if (o.sepia) {
      const [paper, ink] = sepiaPair(o);
      lut = [0, 1, 2].map((c) => Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round(ink[c] + (v * (paper[c] - ink[c])) / 255)));
    } else {
      const ink = INK[o.level] ?? INK[1];
      lut = [0, 1, 2].map((c) => Uint8ClampedArray.from({ length: 256 }, (_, v) => Math.round((PAPER + (v * (ink - PAPER)) / 255) * (o.warm ? WARM[c] : 1))));
    }
    luts.set(key, lut);
  }
  return lut;
}

/** Sepia in place: every channel goes through the sepia tables (white -> cream, black -> brown). */
function sepiaPixels(data: Uint8ClampedArray, o: NightOptions): void {
  const [lr, lg, lb] = nightLut(o);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = lr[data[i]];
    data[i + 1] = lg[data[i + 1]];
    data[i + 2] = lb[data[i + 2]];
  }
}

/**
 * Inverts lightness in place, keeping hue. Every channel shifts by 255 - 2Y, where Y is the
 * perceived luminance, so the result has luminance 255 - Y: dark blue and red text come out as
 * light as black text does (a plain HSL flip left them dark). The result then goes through the
 * night tables. Runs of identical pixels (paper, solid fills) reuse the last result.
 */
export function nightPixels(data: Uint8ClampedArray, width = 0, solid = 0, o: NightOptions = DEFAULT_NIGHT): void {
  if (o.sepia) return sepiaPixels(data, o);
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
  const keep = width > 0 && solid > 0 ? darkAreas(data, width, solid, true) : null;
  const [lr, lg, lb] = nightLut(o);
  let last = -1;
  let lastOut = 0;
  for (let j = 0; j < words.length; j++) {
    if (keep && keep[j]) continue;
    const p = words[j];
    if (p === last) {
      words[j] = lastOut;
      continue;
    }
    const i = j << 2;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const shift = 255 - 2 * ((54 * r + 183 * g + 19 * b) >> 8);
    const nr = r + shift;
    const ng = g + shift;
    const nb = b + shift;
    data[i] = lr[nr < 0 ? 0 : nr > 255 ? 255 : nr];
    data[i + 1] = lg[ng < 0 ? 0 : ng > 255 ? 255 : ng];
    data[i + 2] = lb[nb < 0 ? 0 : nb > 255 ? 255 : nb];
    last = p;
    lastOut = words[j];
  }
  if (keep) softenEdges(data, words, keep, width);
}

/**
 * The anti-aliased rim of a kept dark area would show as a grey or bright outline on the night
 * page. Its outer pixels (kept) take the darkest colour next to them inside the area, then the
 * pixels just outside it (marked 2) take the colour of the area beside them.
 */
function softenEdges(data: Uint8ClampedArray, words: Uint32Array, keep: Uint8Array, w: number): void {
  const h = Math.floor(keep.length / w);
  const lum = (j: number) => data[j << 2] + data[(j << 2) + 1] + data[(j << 2) + 2];
  const rim: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (keep[j] !== 1) continue;
      if ((x > 0 && keep[j - 1] !== 1) || (x < w - 1 && keep[j + 1] !== 1) || (y > 0 && keep[j - w] !== 1) || (y < h - 1 && keep[j + w] !== 1)) rim.push(j);
    }
  const out = rim.map((j) => {
    const x = j % w;
    let best = j;
    for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < keep.length && keep[k] === 1 && lum(k) < lum(best)) best = k;
    return words[best];
  });
  rim.forEach((j, i) => (words[j] = out[i]));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (keep[j] !== 2) continue;
      const k = x > 0 && keep[j - 1] === 1 ? j - 1 : x < w - 1 && keep[j + 1] === 1 ? j + 1 : y > 0 && keep[j - w] === 1 ? j - w : j + w;
      words[j] = words[k];
    }
}

/** A channel maximum below this counts as dark (fills, frames, bars). */
const DARK = 96;

/**
 * Pixels that already read as dark mode, so they keep their colours (1): dark areas thicker than
 * `2 * r` px (frames, bars), dark boxes and panels with the light text inside them (`regions`),
 * however closely that text is set. Thin dark ink (text on paper) is not included. Pixels just
 * outside those areas are marked 2: they take the area's colour, so its anti-aliased edge doesn't
 * turn into a bright outline. Null when the page has nothing thick and dark, which skips the work.
 */
export function darkAreas(data: Uint8ClampedArray, w: number, r: number, regions = false): Uint8Array | null {
  const h = Math.floor(data.length / 4 / w);
  if (w <= 0 || h <= 0 || !hasThickDark(data, w, h, r)) return null;
  const a = new Uint8Array(w * h);
  for (let j = 0, i = 0; j < a.length; j++, i += 4) a[j] = data[i] < DARK && data[i + 1] < DARK && data[i + 2] < DARK ? 1 : 0;
  const b = new Uint8Array(w * h);
  const pass = (rad: number, erode: boolean) => {
    boxPass(a, b, w, h, rad, erode, true);
    boxPass(b, a, w, h, rad, erode, false);
  };
  // Opening drops thin ink; closing fills the light text holes inside what is left.
  pass(r, true);
  pass(2 * r, false); // the opening's dilation and the closing's, in one
  pass(r, true);
  if (regions) {
    addRegions(data, a, w, h, r);
    dropInk(data, a, w, h, r);
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (a[j] !== 0) continue;
      if ((x > 0 && a[j - 1] === 1) || (x < w - 1 && a[j + 1] === 1) || (y > 0 && a[j - w] === 1) || (y < h - 1 && a[j + w] === 1)) a[j] = 2;
    }
  return a;
}

/**
 * Some 2r x 2r tile of the page is at least 40% dark: anything thick enough to keep (a 2r-thick
 * bar covers half of some tile) must show up here. Plain text pages stay below it.
 */
function hasThickDark(data: Uint8ClampedArray, w: number, h: number, r: number): boolean {
  const t = Math.max(2, 2 * r);
  const tw = Math.ceil(w / t);
  const cnt = new Uint32Array(tw);
  for (let ty = 0; ty * t < h; ty++) {
    cnt.fill(0);
    const y1 = Math.min(h, (ty + 1) * t);
    for (let y = ty * t; y < y1; y++)
      for (let x = 0, i = y * w * 4; x < w; x++, i += 4) if (data[i] < DARK && data[i + 1] < DARK && data[i + 2] < DARK) cnt[(x / t) | 0]++;
    for (let k = 0; k < tw; k++) if (cnt[k] >= 0.4 * t * (y1 - ty * t)) return true;
  }
  return false;
}

/**
 * Dark boxes, found as connected dark shapes on a half-resolution grid (a cell is dark when all
 * its pixels are). A shape at least 6r long and 4r across that fills 30% of its bounding box is a box:
 * it is kept with the light shapes it encloses that are thin in some direction (text lines, rules),
 * however tight the lines are; a large light panel inside a dark frame is still recoloured. Text
 * on paper is many small shapes and a table's rules fill little of their box, so neither qualifies.
 */
function addRegions(data: Uint8ClampedArray, a: Uint8Array, w: number, h: number, r: number): void {
  // Half resolution on full-size pages; thumbnails are too small to lose half their pixels.
  const k = r >= 4 ? 2 : 1;
  const cw = Math.ceil(w / k);
  const ch = Math.ceil(h / k);
  const n = cw * ch;
  const dark = new Uint8Array(n).fill(1);
  for (let y = 0, i = 0; y < h; y++) {
    const row = ((y / k) | 0) * cw;
    for (let x = 0; x < w; x++, i += 4) if (!(data[i] < DARK && data[i + 1] < DARK && data[i + 2] < DARK)) dark[row + ((x / k) | 0)] = 0;
  }
  const label = new Int32Array(n);
  const queue = new Int32Array(n);
  const keep = new Uint8Array(n);
  const seen = new Int32Array(n);
  // A box is 6r long and 4r across at least: a 26pt label pill must count, or only blocks of it stay.
  const minSide = Math.max(4, Math.ceil((6 * r) / k));
  const minShort = Math.max(4, Math.ceil((4 * r) / k));
  let id = 0;
  for (let start = 0; start < n; start++) {
    if (!dark[start] || label[start]) continue;
    id++;
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1, count = 0;
    let head = 0, tail = 0;
    const grow = (c: number) => {
      label[c] = id;
      queue[tail++] = c;
    };
    const visit = (c: number) => {
      seen[c] = id;
      queue[tail++] = c;
    };
    grow(start);
    while (head < tail) {
      const c = queue[head++];
      const cx = c % cw;
      const cy = (c / cw) | 0;
      count++;
      if (cx < x0) x0 = cx;
      if (cx > x1) x1 = cx;
      if (cy < y0) y0 = cy;
      if (cy > y1) y1 = cy;
      if (cx > 0 && dark[c - 1] && !label[c - 1]) grow(c - 1);
      if (cx < cw - 1 && dark[c + 1] && !label[c + 1]) grow(c + 1);
      if (cy > 0 && dark[c - cw] && !label[c - cw]) grow(c - cw);
      if (cy < ch - 1 && dark[c + cw] && !label[c + cw]) grow(c + cw);
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (Math.max(bw, bh) < minSide || Math.min(bw, bh) < minShort || count < 0.3 * bw * bh) continue;
    // Keep the shape and the small light shapes it encloses (text, rules), not large light panels.
    const hole = Math.max(3, Math.ceil((6 * r) / k));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const c = y * cw + x;
        if (label[c] === id) {
          keep[c] = 1;
          continue;
        }
        if (seen[c] === id) continue;
        // One light shape inside the box: does it reach the box's edge, and how big is it?
        const hy0 = y; // the scan reaches a shape at its top row first
        let hx0 = x, hx1 = x, hy1 = y, open = false;
        head = tail = 0;
        visit(c);
        while (head < tail) {
          const q = queue[head++];
          const qx = q % cw;
          const qy = (q / cw) | 0;
          if (qx === x0 || qx === x1 || qy === y0 || qy === y1) open = true;
          if (qx < hx0) hx0 = qx;
          if (qx > hx1) hx1 = qx;
          if (qy > hy1) hy1 = qy;
          if (qx > x0 && label[q - 1] !== id && seen[q - 1] !== id) visit(q - 1);
          if (qx < x1 && label[q + 1] !== id && seen[q + 1] !== id) visit(q + 1);
          if (qy > y0 && label[q - cw] !== id && seen[q - cw] !== id) visit(q - cw);
          if (qy < y1 && label[q + cw] !== id && seen[q + cw] !== id) visit(q + cw);
        }
        if (open || (hx1 - hx0 + 1 > hole && hy1 - hy0 + 1 > hole)) continue;
        for (let i = 0; i < tail; i++) keep[queue[i]] = 1;
      }
  }
  if (!id) return;
  // Cells next to a kept cell: their dark pixels belong to the box's edge.
  const edge = new Uint8Array(n);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      if (!keep[cy * cw + cx]) continue;
      for (let y = Math.max(0, cy - 1); y <= Math.min(ch - 1, cy + 1); y++)
        for (let x = Math.max(0, cx - 1); x <= Math.min(cw - 1, cx + 1); x++) edge[y * cw + x] = 1;
    }
  const col = new Uint32Array(w);
  for (let x = 0; x < w; x++) col[x] = (x / k) | 0;
  for (let y = 0, j = 0; y < h; y++) {
    const row = ((y / k) | 0) * cw;
    for (let x = 0; x < w; x++, j++) {
      const c = row + col[x];
      if (keep[c]) a[j] = 1;
      else if (!a[j] && edge[c]) {
        const i = j << 2;
        if (data[i] < DARK && data[i + 1] < DARK && data[i + 2] < DARK) a[j] = 1;
      }
    }
  }
}

/**
 * Huge letters are thick and dark too, but kept dark they would vanish into the night page. A kept
 * dark shape is ink when it is at most 30r tall (150pt) and either ragged (it fills under 70% of
 * its box, enclosed holes counted as filled: a word, a letter) or a small solid bar (an alef, an I,
 * a dot: up to 6r x 20r). Light text inside a dark box is not affected: shapes mostly surrounded
 * by a kept area stay.
 */
function dropInk(data: Uint8ClampedArray, a: Uint8Array, w: number, h: number, r: number): void {
  const isDark = (j: number) => data[j << 2] < DARK && data[(j << 2) + 1] < DARK && data[(j << 2) + 2] < DARK;
  const seen = new Uint8Array(w * h);
  const queue: number[] = [];
  const ink: { x0: number; y0: number; x1: number; y1: number; px: number[] }[] = [];
  for (let start = 0; start < a.length; start++) {
    if (a[start] !== 1 || seen[start] || !isDark(start)) continue;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    queue.length = 0;
    queue.push(start);
    seen[start] = 1;
    // Keeps counting past 30r tall only to mark the whole shape as visited.
    for (let head = 0; head < queue.length; head++) {
      const j = queue[head];
      const x = j % w;
      const y = (j / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !seen[j - 1] && isDark(j - 1)) seen[(queue.push(j - 1), j - 1)] = 1;
      if (x < w - 1 && !seen[j + 1] && isDark(j + 1)) seen[(queue.push(j + 1), j + 1)] = 1;
      if (y > 0 && !seen[j - w] && isDark(j - w)) seen[(queue.push(j - w), j - w)] = 1;
      if (y < h - 1 && !seen[j + w] && isDark(j + w)) seen[(queue.push(j + w), j + w)] = 1;
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (bh > 30 * r) continue;
    // Shapes cut off by the page edge are bands and panels, not letters.
    if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue;
    const bar = Math.max(bw, bh) <= 20 * r && Math.min(bw, bh) <= 6 * r;
    if (!bar && filledShare(queue, x0, y0, bw, bh, w) >= 0.7) continue;
    // Inside a kept dark box (the middle of a light letter there): part of the box.
    let around = 0;
    let kept = 0;
    const m = r + 1;
    const ring = (j: number) => {
      around++;
      if (a[j] === 1) kept++;
    };
    for (let x = Math.max(0, x0 - m); x <= Math.min(w - 1, x1 + m); x++)
      for (const y of [y0 - m, y1 + m]) if (y >= 0 && y < h) ring(y * w + x);
    for (let y = Math.max(0, y0 - m); y <= Math.min(h - 1, y1 + m); y++)
      for (const x of [x0 - m, x1 + m]) if (x >= 0 && x < w) ring(y * w + x);
    if (kept >= around * 0.6) continue;
    ink.push({ x0, y0, x1, y1, px: queue.slice() });
  }
  // The mask around each letter goes too (its filled counters and soft edge).
  for (const s of ink) {
    for (const j of s.px) a[j] = 0;
  }
  if (ink.length) dropLight(a, w, isDark);
  for (const s of ink) {
    for (let y = Math.max(0, s.y0 - 1); y <= Math.min(h - 1, s.y1 + 1); y++)
      for (let x = Math.max(0, s.x0 - 1); x <= Math.min(w - 1, s.x1 + 1); x++) if (!isDark(y * w + x)) a[y * w + x] = 0;
  }
}

/** Clears kept patches left with nothing dark in them (the gaps between dropped letters). */
function dropLight(a: Uint8Array, w: number, isDark: (j: number) => boolean): void {
  const seen = new Uint8Array(a.length);
  for (let start = 0; start < a.length; start++) {
    if (a[start] !== 1 || seen[start]) continue;
    const q = [start];
    seen[start] = 1;
    let dark = false;
    const visit = (j: number) => {
      if (j < 0 || j >= a.length || a[j] !== 1 || seen[j]) return;
      seen[j] = 1;
      q.push(j);
    };
    for (let head = 0; head < q.length; head++) {
      const j = q[head];
      dark ||= isDark(j);
      if (j % w > 0) visit(j - 1);
      if (j % w < w - 1) visit(j + 1);
      visit(j - w);
      visit(j + w);
    }
    if (!dark) for (const j of q) a[j] = 0;
  }
}

/** Share of its bounding box a shape covers, counting the holes it encloses. */
function filledShare(px: number[], x0: number, y0: number, bw: number, bh: number, w: number): number {
  // One cell of margin, so the outside is one connected area.
  const gw = bw + 2;
  const gh = bh + 2;
  const g = new Uint8Array(gw * gh);
  for (const j of px) g[(((j / w) | 0) - y0 + 1) * gw + (j % w) - x0 + 1] = 1;
  const q = [0];
  g[0] = 2;
  for (let head = 0; head < q.length; head++) {
    const c = q[head];
    const x = c % gw;
    if (x > 0 && !g[c - 1]) g[(q.push(c - 1), c - 1)] = 2;
    if (x < gw - 1 && !g[c + 1]) g[(q.push(c + 1), c + 1)] = 2;
    if (c >= gw && !g[c - gw]) g[(q.push(c - gw), c - gw)] = 2;
    if (c < gw * (gh - 1) && !g[c + gw]) g[(q.push(c + gw), c + gw)] = 2;
  }
  return 1 - (q.length - (gw * gh - bw * bh)) / (bw * bh);
}

/**
 * One 1D box min (erode) or max (dilate) of radius `r` over rows or columns of a 0/1 mask.
 * Erosion only counts pixels inside the canvas, so areas touching the edge survive.
 */
function boxPass(src: Uint8Array, dst: Uint8Array, w: number, h: number, r: number, erode: boolean, rows: boolean): void {
  const len = rows ? w : h;
  const lines = rows ? h : w;
  const step = rows ? 1 : w;
  const sum = new Int32Array(len + 1);
  for (let l = 0; l < lines; l++) {
    const base = rows ? l * w : l;
    for (let k = 0; k < len; k++) sum[k + 1] = sum[k] + src[base + k * step];
    for (let k = 0; k < len; k++) {
      const lo = k - r < 0 ? 0 : k - r;
      const hi = k + r + 1 > len ? len : k + r + 1;
      const n = sum[hi] - sum[lo];
      dst[base + k * step] = erode ? (n === hi - lo ? 1 : 0) : n > 0 ? 1 : 0;
    }
  }
}

/**
 * True when the page is already dark (slides, dark-themed PDFs): more than half of a pixel sample is
 * dark and there is little paper. Such a page is left as it is at night; recolouring it would only
 * flip its gaps to bright. A dark panel beside white paper doesn't count: the paper would glare.
 */
export function isDarkPage(data: Uint8ClampedArray): boolean {
  const n = data.length >> 2;
  if (n === 0) return false;
  const step = n > 4096 ? 7 : 1;
  let dark = 0;
  let light = 0;
  let seen = 0;
  for (let j = 0; j < n; j += step, seen++) {
    const i = j << 2;
    if (data[i] < DARK && data[i + 1] < DARK && data[i + 2] < DARK) dark++;
    else if (data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200) light++;
  }
  return dark * 2 > seen && light * 4 < seen;
}

/**
 * The paper colour of a picture that is really a page: a scan (white, grey or yellowed paper), or a
 * figure or chart on white. Null for photos. Paper pictures are recoloured with the page, so a
 * scanned book reads well at night; photos keep their colours.
 */
export function paperColor(data: Uint8ClampedArray): [number, number, number] | null {
  const n = data.length >> 2;
  if (n === 0) return null;
  const step = n > 8192 ? 5 : 1;
  // The commonest colour, as a 16-level-per-channel bucket, then its mean.
  const count = new Uint32Array(4096);
  const bucket = (i: number) => ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
  let seen = 0;
  for (let j = 0; j < n; j += step, seen++) count[bucket(j << 2)]++;
  let top = 0;
  for (let k = 1; k < 4096; k++) if (count[k] > count[top]) top = k;
  const c: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < n; j += step) {
    const i = j << 2;
    if (bucket(i) !== top) continue;
    c[0] += data[i];
    c[1] += data[i + 1];
    c[2] += data[i + 2];
  }
  for (let k = 0; k < 3; k++) c[k] = Math.round(c[k] / count[top]);
  const white = Math.min(...c) > 225;
  if (whitePage(data, step)) return white ? c : [255, 255, 255];
  const chroma = Math.max(...c) - Math.min(...c);
  // Paper is bright, and neutral or yellowed: a blue sky or a green field is a photo.
  if (Math.min(...c) < 130 || chroma > 80 || c[0] < c[2] - 12 || c[1] < c[2] - 12) return null;
  let near = 0;
  let colour = 0;
  const left = new Uint32Array(4096);
  for (let j = 0; j < n; j += step) {
    const i = j << 2;
    const d0 = data[i] - c[0];
    const d1 = data[i + 1] - c[1];
    const d2 = data[i + 2] - c[2];
    if (Math.abs(d0) < 40 && Math.abs(d1) < 40 && Math.abs(d2) < 40) {
      near++;
      continue;
    }
    left[bucket(i)]++;
    // Colour measured against the paper, so black ink on yellow paper has none.
    const r = (data[i] * 255) / c[0];
    const g = (data[i + 1] * 255) / c[1];
    const b = (data[i + 2] * 255) / c[2];
    if (Math.max(r, g, b) - Math.min(r, g, b) > 64) colour++;
  }
  if (near >= seen * 0.6 && colour < seen * 0.08) return c;
  // A colourful chart or diagram on white: its colours are few and flat, a photo's are many.
  if (white && near >= seen * 0.4) {
    const flat = [...left].sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0);
    if (flat >= (seen - near) * 0.7) return c;
  }
  return null;
}

/** Whether a picture is paper (recoloured with the page) rather than a photo. */
export const paperLike = (data: Uint8ClampedArray): boolean => paperColor(data) !== null;

/** Mostly white, hardly any colour: a clean scan, or a figure on white. */
function whitePage(data: Uint8ClampedArray, step: number): boolean {
  const n = data.length >> 2;
  let light = 0;
  let colour = 0;
  let seen = 0;
  for (let j = 0; j < n; j += step, seen++) {
    const i = j << 2;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (min > 190) light++;
    if (max - min > 48) colour++;
  }
  return light >= seen * 0.55 && colour < seen * 0.08;
}

type Rect = { x: number; y: number; w: number; h: number };

/** About 10 000 evenly spread pixels of a box of the page. */
export function samplePixels(data: Uint8ClampedArray, width: number, b: Rect): Uint8ClampedArray {
  const s = Math.max(1, Math.floor(Math.sqrt((b.w * b.h) / 10000)));
  const out = new Uint8ClampedArray(Math.ceil(b.w / s) * Math.ceil(b.h / s) * 4);
  let o = 0;
  for (let y = b.y; y < b.y + b.h; y += s)
    for (let x = b.x; x < b.x + b.w; x += s, o += 4) {
      const i = (y * width + x) * 4;
      out[o] = data[i];
      out[o + 1] = data[i + 1];
      out[o + 2] = data[i + 2];
      out[o + 3] = data[i + 3];
    }
  return out;
}

/** Scans cut into strips or tiles are judged whole, or one page would come out half recoloured. */
export function joinTiles(boxes: Rect[]): number[][] {
  const groups = boxes.map((b, i) => ({ b, of: [i] }));
  if (boxes.length > 300) return groups.map((g) => g.of);
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < groups.length; i++)
      for (let j = groups.length - 1; j > i; j--) {
        const a = groups[i].b;
        const c = groups[j].b;
        const x = Math.min(a.x, c.x);
        const y = Math.min(a.y, c.y);
        const w = Math.max(a.x + a.w, c.x + c.w) - x;
        const h = Math.max(a.y + a.h, c.y + c.h) - y;
        const side = (Math.abs(a.w - c.w) <= 2 && w <= Math.max(a.w, c.w) + 2) || (Math.abs(a.h - c.h) <= 2 && h <= Math.max(a.h, c.h) + 2);
        if (!side || w > a.w + c.w + 2 || h > a.h + c.h + 2) continue;
        groups[i] = { b: { x, y, w, h }, of: [...groups[i].of, ...groups[j].of] };
        groups.splice(j, 1);
        again = true;
      }
  }
  return groups.map((g) => g.of);
}

/** Yellowed or grey paper becomes white in place, so it ends up as dark (or as cream) as any other page. */
export function whiten(data: Uint8ClampedArray, width: number, b: Rect, c: [number, number, number]): void {
  const lut = c.map((v) => Uint8ClampedArray.from({ length: 256 }, (_, k) => (k * 255) / v));
  for (let y = b.y; y < b.y + b.h; y++)
    for (let x = b.x, i = (y * width + b.x) * 4; x < b.x + b.w; x++, i += 4) {
      data[i] = lut[0][data[i]];
      data[i + 1] = lut[1][data[i + 1]];
      data[i + 2] = lut[2][data[i + 2]];
    }
}

/** Half the thickness (in canvas px) a dark area needs to stay dark: 5pt at the given px per point. */
export const solidRadius = (pxPerPt: number) => Math.max(1, Math.round(5 * pxPerPt));

/**
 * Applies night mode to a drawn page canvas. `images` comes from `pageImages.ts`: per image three
 * corners (x0,y0 x1,y1 x2,y2, as fractions of the canvas) of the parallelogram it covers. Photos there
 * are copied back from the original (a little dimmed); scans and figures on white are recoloured.
 * Resolves false when the page was left alone because it is already dark. `light` skips that
 * check, for a canvas holding part of a page whose whole was found light.
 */
export async function applyNight(
  canvas: HTMLCanvasElement,
  images: ArrayLike<number> | null | undefined,
  cancelled?: () => boolean,
  solid = 0,
  o: NightOptions = DEFAULT_NIGHT,
  light = false,
): Promise<boolean> {
  try {
    return await recolour(canvas, images, cancelled, solid, o, light);
  } catch {
    // No memory to read the page back: a plain CSS recolour beats a blank or glaring page.
    if (!cancelled?.()) canvas.classList.add(o.sepia ? "sepia-fallback" : "night-fallback");
    return true;
  }
}

async function recolour(
  canvas: HTMLCanvasElement,
  images: ArrayLike<number> | null | undefined,
  cancelled: (() => boolean) | undefined,
  solid: number,
  o: NightOptions,
  light: boolean,
): Promise<boolean> {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0 || canvas.height === 0) return false;
  const { width: w, height: h } = canvas;
  const pixels = () => ctx.getImageData(0, 0, w, h).data;
  const first = pixels();
  if (!light && isDarkPage(first)) return false;
  const all: { q: number[]; b: Rect }[] = [];
  for (let i = 0; images && i + 5 < images.length; i += 6) {
    const [x0, y0, x1, y1, x2, y2] = [images[i] * w, images[i + 1] * h, images[i + 2] * w, images[i + 3] * h, images[i + 4] * w, images[i + 5] * h];
    // The fourth corner completes the parallelogram opposite (x0, y0).
    const q = [x0, y0, x1, y1, x1 + x2 - x0, y1 + y2 - y0, x2, y2];
    const b = quadsBox([q], w, h);
    if (b) all.push({ q, b });
  }
  const quads: number[][] = [];
  const tinted: { b: Rect; c: [number, number, number] }[] = [];
  for (const of of joinTiles(all.map((x) => x.b))) {
    const qs = of.map((i) => all[i].q);
    const b = quadsBox(qs, w, h)!;
    const c = paperColor(samplePixels(first, w, b));
    if (!c) quads.push(...qs);
    else if (Math.min(...c) < 240) tinted.push({ b, c });
  }
  // Only the area the photos cover is kept aside, not a second full-page bitmap.
  const box = quadsBox(quads, w, h);
  let original: HTMLCanvasElement | null = null;
  if (box) {
    original = document.createElement("canvas");
    original.width = box.w;
    original.height = box.h;
    original.getContext("2d")!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
  }
  for (const x of tinted) whiten(first, w, x.b, x.c);
  const data = await nightOffThread(first, w, solid, o).catch(() => {
    const d = pixels(); // the canvas is untouched until putImageData below
    for (const x of tinted) whiten(d, w, x.b, x.c);
    nightPixels(d, w, solid, o);
    return d;
  });
  if (cancelled?.()) {
    if (original) original.width = original.height = 0;
    return true;
  }
  ctx.putImageData(new ImageData(data, w, h), 0, 0);
  if (!original || !box) return true;
  const dim = o.sepia ? (PHOTO_WARM[o.level] ?? 0) : (PHOTO_DIM[o.level] ?? 0);
  const [paper] = sepiaPair(o);
  for (const q of quads) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(q[0], q[1]);
    for (let k = 2; k < 8; k += 2) ctx.lineTo(q[k], q[k + 1]);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(original, box.x, box.y);
    if (dim > 0) {
      ctx.globalAlpha = dim;
      if (o.sepia) ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = o.sepia ? `rgb(${paper.join(",")})` : "black";
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    ctx.restore();
  }
  original.width = original.height = 0;
  return true;
}

/** Whole-pixel bounding box of the quads, clamped to the canvas; null when nothing is inside. */
export function quadsBox(quads: number[][], w: number, h: number): Rect | null {
  if (!quads.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of quads)
    for (let k = 0; k < 8; k += 2) {
      x0 = Math.min(x0, q[k]);
      x1 = Math.max(x1, q[k]);
      y0 = Math.min(y0, q[k + 1]);
      y1 = Math.max(y1, q[k + 1]);
    }
  const x = Math.max(0, Math.floor(x0));
  const y = Math.max(0, Math.floor(y0));
  const bw = Math.min(w, Math.ceil(x1)) - x;
  const bh = Math.min(h, Math.ceil(y1)) - y;
  return bw > 0 && bh > 0 ? { x, y, w: bw, h: bh } : null;
}

// ---- Off the main thread ---------------------------------------------------

type Lane = { worker: Worker; waiting: Map<number, { resolve(buf: ArrayBuffer): void; reject(e: Error): void }> };
let lanes: Lane[] | null | undefined;
let nextId = 0;
/** Idle workers are stopped after this long (their memory goes back); the next page starts new ones. */
export const NIGHT_WORKER_IDLE_MS = 30_000;
let idle: ReturnType<typeof setTimeout> | undefined;
function stopWhenIdle(): void {
  clearTimeout(idle);
  idle = setTimeout(() => {
    if (!lanes || lanes.some((l) => l.waiting.size)) return;
    for (const l of lanes) l.worker.terminate();
    lanes = undefined;
  }, NIGHT_WORKER_IDLE_MS);
}

/** How many night workers: two where the cores allow, so two pages on screen are recoloured at once. */
export function nightLanes(cores: number): number {
  return cores >= 4 ? 2 : 1;
}

function startLane(): Lane {
  const worker = new Worker(new URL("./nightWorker.ts", import.meta.url), { type: "module" });
  const lane: Lane = { worker, waiting: new Map() };
  worker.onmessage = (e: MessageEvent<{ id: number; buf: ArrayBuffer }>) => {
    lane.waiting.get(e.data.id)?.resolve(e.data.buf);
    lane.waiting.delete(e.data.id);
    if (lane.waiting.size === 0) stopWhenIdle();
  };
  // A broken worker: fall back to the main thread from now on, and fail the pages still
  // waiting (their pixels went to the worker) so the caller can redo them instead of hanging.
  worker.onerror = worker.onmessageerror = () => {
    for (const l of lanes ?? []) {
      l.worker.terminate();
      for (const w of l.waiting.values()) w.reject(new Error("night worker failed"));
      l.waiting.clear();
    }
    lanes = null;
  };
  return lane;
}

/** The least busy night worker (started on first use), or null when workers can't run here. */
function nightWorker(): Lane | null {
  if (lanes === undefined) {
    try {
      lanes = Array.from({ length: nightLanes(navigator.hardwareConcurrency ?? 2) }, startLane);
    } catch {
      lanes = null;
    }
  }
  if (!lanes) return null;
  return lanes.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a));
}

/** nightPixels in a worker (the buffer is moved there and back, not copied); inline if workers fail. */
export async function nightOffThread(
  data: Uint8ClampedArray<ArrayBuffer>,
  width = 0,
  solid = 0,
  o: NightOptions = DEFAULT_NIGHT,
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const lane = typeof Worker === "undefined" ? null : nightWorker();
  if (!lane) {
    nightPixels(data, width, solid, o);
    return data;
  }
  const id = nextId++;
  clearTimeout(idle);
  const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
    lane.waiting.set(id, { resolve, reject });
    lane.worker.postMessage({ id, buf: data.buffer, width, solid, o }, [data.buffer]);
  });
  return new Uint8ClampedArray(buf);
}
