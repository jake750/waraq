// A drawing made by hand: strokes in their own units, kept beside the picture they were drawn into
// so it can be opened and changed again. Pure, apart from `inkPicture` (canvas).

import { cutInk, polygonsPath, pressPolygons, shapeOf, varies } from "../editor/pen";
import { svgStroke } from "../editor/geometry";
import type { Mark, Pt } from "../editor/marks";

export type Stroke = { color: string; width: number; hl?: boolean; paths: Pt[][]; press?: number[][] };
export type InkPaper = "none" | "lines" | "grid" | "dots";
export type Drawing = { v: 1; w: number; h: number; paper: InkPaper; strokes: Stroke[] };

export const INK_W = 800;
export const INK_COLORS = ["#1b1f2a", "#d93025", "#e8710a", "#f9ab00", "#188038", "#1a73e8", "#9334e6", "#7a5230"];
export const INK_WIDTHS = [2, 4, 7, 12];

const isPt = (p: unknown): p is Pt => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n));

/** A stored drawing, or null when it isn't one. */
export function readInk(text: string | null | undefined): Drawing | null {
  try {
    const d = JSON.parse(text ?? "") as Drawing;
    const ok =
      d?.v === 1 &&
      d.w > 0 &&
      d.h > 0 &&
      d.h < 20_000 &&
      Array.isArray(d.strokes) &&
      d.strokes.every((s) => /^#[0-9a-f]{6}$/i.test(s.color) && s.width > 0 && Array.isArray(s.paths) && s.paths.every((p) => Array.isArray(p) && p.length > 0 && p.every(isPt)));
    return ok ? { v: 1, w: d.w, h: d.h, paper: (["lines", "grid", "dots"] as string[]).includes(d.paper) ? d.paper : "none", strokes: d.strokes } : null;
  } catch {
    return null;
  }
}

/** SVG path data of a stroke, and whether it is filled (pressure) or stroked. */
export function strokePath(s: Stroke): { d: string; filled: boolean } {
  if (s.press?.length && s.press.some(varies)) return { d: s.paths.map((p, i) => polygonsPath(pressPolygons(p, s.press![i], s.width))).join(""), filled: true };
  return { d: s.paths.map((p) => svgStroke(p)).join(" "), filled: false };
}

/** The straightened form of a stroke held still at its end; null when it looks like no shape. */
export function straighten(pts: Pt[]): Pt[][] | null {
  const s = shapeOf(pts);
  if (!s) return null;
  if (s.kind === "line") return [[s.a, s.b]];
  // Sides as separate lines: one curve through the corners would round them.
  const sides = (c: Pt[]) => c.map((p, i): Pt[] => [p, c[(i + 1) % c.length]]);
  if (s.kind === "polygon") return sides(s.pts);
  const [[x0, y0], [x1, y1]] = [s.a, s.b];
  if (s.kind === "rect") return sides([s.a, [x1, y0], s.b, [x0, y1]]);
  const [cx, cy, rx, ry] = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  return [Array.from({ length: 49 }, (_, i): Pt => [cx + rx * Math.cos((i * Math.PI) / 24), cy + ry * Math.sin((i * Math.PI) / 24)])];
}

/** The strokes left after the eraser passed along `path`; the same array when it missed. */
export function eraseInk(strokes: Stroke[], path: Pt[], radius: number): Stroke[] {
  let hit = false;
  const out = strokes.flatMap((s) => {
    const m = { id: "", page: 0, kind: "ink", color: s.color, width: s.width, paths: s.paths, ...(s.press ? { press: s.press } : {}) } as unknown as Extract<Mark, { kind: "ink" }>;
    const cut = cutInk(m, path, radius);
    if (cut === m) return [s];
    hit = true;
    return cut ? [{ ...s, paths: cut.paths, ...(cut.press ? { press: cut.press } : {}) }] : [];
  });
  return hit ? out : strokes;
}

/** How far down the drawing goes (its picture is cut there). */
export const inkBottom = (d: Drawing): number => Math.min(d.h, Math.max(60, ...d.strokes.flatMap((s) => s.paths.flatMap((p) => p.map(([, y]) => y + s.width)))) + 24);

/**
 * The size of a new sheet on a screen of this shape (width / height): as wide as INK_W, or bigger only as
 * far as the ink already on it needs. So turning a tablet fills the screen again and loses no stroke.
 */
export function sheetFor(shape: number, strokes: Stroke[]): [number, number] {
  const k = Number.isFinite(shape) && shape > 0.05 ? shape : 0.75;
  let [right, bottom] = [INK_W, 0];
  for (const s of strokes)
    for (const path of s.paths)
      for (const [x, y] of path) {
        right = Math.max(right, x + s.width);
        bottom = Math.max(bottom, y + s.width);
      }
  const w = Math.ceil(Math.max(right, bottom * k));
  return [w, Math.round(w / k)];
}

export const PAPER_STEP = 32;
/** Lines of the paper as path data. */
export function paperPath(paper: InkPaper, w: number, h: number): string {
  let d = "";
  if (paper === "lines" || paper === "grid") for (let y = PAPER_STEP; y < h; y += PAPER_STEP) d += `M0 ${y}H${w}`;
  if (paper === "grid") for (let x = PAPER_STEP; x < w; x += PAPER_STEP) d += `M${x} 0V${h}`;
  if (paper === "dots") for (let y = PAPER_STEP; y < h; y += PAPER_STEP) for (let x = PAPER_STEP; x < w; x += PAPER_STEP) d += `M${x} ${y}h0.01`;
  return d;
}

/** The drawing as a PNG data: URL on white paper (it must show on a dark note and in a Word file). */
export function inkPicture(d: Drawing, scale = 2): string {
  const h = Math.ceil(inkBottom(d));
  const c = document.createElement("canvas");
  c.width = d.w * scale;
  c.height = h * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, d.w, h);
  g.lineCap = g.lineJoin = "round";
  if (d.paper !== "none") {
    g.strokeStyle = "#d5dbe6";
    g.lineWidth = d.paper === "dots" ? 3 : 1;
    g.stroke(new Path2D(paperPath(d.paper, d.w, h)));
  }
  for (const s of d.strokes) {
    const { d: path, filled } = strokePath(s);
    g.globalAlpha = s.hl ? 0.4 : 1;
    g.globalCompositeOperation = s.hl ? "multiply" : "source-over";
    g.fillStyle = g.strokeStyle = s.color;
    g.lineWidth = s.width;
    if (filled) g.fill(new Path2D(path));
    else g.stroke(new Path2D(path));
  }
  const url = c.toDataURL("image/png");
  c.width = c.height = 0;
  return url;
}
