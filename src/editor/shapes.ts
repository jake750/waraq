// Shapes shared by the editor's drawing (SVG) and the saved file (PDF content): the wavy line
// under text, and the scalloped edge of a cloud box. All in PDF user space.
import type { Pt, Rect } from "./marks";

/** The zigzag of a wavy underline along the bottom of a text line `r`. */
export function squiggle(r: Rect, weight = 3): Pt[] {
  const amp = Math.max(0.8, r.h * (weight < 3 ? 0.05 : weight > 3 ? 0.11 : 0.08));
  const step = amp * 2;
  const y = r.y + amp;
  const n = Math.max(2, Math.round(r.w / step));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) pts.push([r.x + (r.w * i) / n, y + (i % 2 ? amp : -amp)]);
  return pts;
}

/** One scallop: from `from`, curving outwards, to the last point. */
export type Curve = [Pt, Pt, Pt];

/**
 * The scallops of a cloud around the box (x0, y0)–(x1, y1), going round it once, each a half
 * circle about `size` wide bulging outwards. Returns the start point and the curves.
 */
export function cloudCurves(x0: number, y0: number, x1: number, y1: number, size: number): { start: Pt; curves: Curve[] } {
  const corners: Pt[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  // The box goes round anticlockwise (y up), so the outside is to the right of each side.
  const curves: Curve[] = [];
  for (let s = 0; s < 4; s++) {
    const [a, b] = [corners[s], corners[(s + 1) % 4]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / size));
    const [ux, uy] = [(b[0] - a[0]) / len || 0, (b[1] - a[1]) / len || 0];
    const [nx, ny] = [uy, -ux]; // outward normal
    const bulge = ((len / n) / 2) * (4 / 3);
    for (let i = 0; i < n; i++) {
      const p: Pt = [a[0] + (b[0] - a[0]) * (i / n), a[1] + (b[1] - a[1]) * (i / n)];
      const q: Pt = [a[0] + (b[0] - a[0]) * ((i + 1) / n), a[1] + (b[1] - a[1]) * ((i + 1) / n)];
      curves.push([
        [p[0] + nx * bulge, p[1] + ny * bulge],
        [q[0] + nx * bulge, q[1] + ny * bulge],
        q,
      ]);
    }
  }
  return { start: corners[0], curves };
}

/** A caret (insert mark) whose tip is at `at`: the two strokes of a ^, `h` tall. */
export function caretPts(at: Pt, h = 9): Pt[] {
  return [
    [at[0] - h * 0.55, at[1] - h],
    at,
    [at[0] + h * 0.55, at[1] - h],
  ];
}

/** How wide a cloud's scallops are, for a box `w` × `h` points. */
export const cloudSize = (w: number, h: number) => Math.max(6, Math.min(16, Math.min(w, h) / 3));
