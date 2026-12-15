// A signature photographed on paper, turned into clean ink on a transparent background: the
// paper's brightness is measured, everything near it becomes see-through, and the strokes take
// the chosen ink colour (soft edges kept, so it doesn't look cut out).

/** Brightness of each pixel, 0–255. */
const lumOf = (px: Uint8ClampedArray, i: number) => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];

/** The value below which a share `q` (0–1) of the samples fall. */
function percentile(values: Float32Array, q: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
}

/**
 * The strokes of a photographed signature in `ink` on transparency, or null when the photo has
 * no clear writing (too little difference between paper and ink).
 */
export function inkFromPhoto(px: Uint8ClampedArray, w: number, h: number, ink: [number, number, number]): Uint8ClampedArray | null {
  const n = w * h;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = lumOf(px, i * 4);
  // Paper: most of the photo is paper, so a high percentile; ink: the darkest few.
  const paper = percentile(lum, 0.75);
  const dark = percentile(lum, 0.005);
  if (paper - dark < 50) return null;
  const hi = dark + (paper - dark) * 0.72; // lighter than this: paper (see-through)
  const lo = dark + (paper - dark) * 0.38; // darker than this: full ink
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const l = lum[i];
    const a = l <= lo ? 255 : l >= hi ? 0 : Math.round((255 * (hi - l)) / (hi - lo));
    const o = i * 4;
    out[o] = ink[0];
    out[o + 1] = ink[1];
    out[o + 2] = ink[2];
    out[o + 3] = a;
  }
  return out;
}

/** The box (in pixels) around everything at least `min` opaque, with `pad` around it; null when empty. */
export function inkBounds(rgba: Uint8ClampedArray, w: number, h: number, pad = 6, min = 40): { x: number; y: number; w: number; h: number } | null {
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (rgba[(y * w + x) * 4 + 3] >= min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
