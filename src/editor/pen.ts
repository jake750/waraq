// The pen beyond a plain line: strokes that follow the pen's pressure, shapes straightened by
// holding still at the end of a stroke, and an eraser that cuts strokes instead of removing them.
// Pure geometry, in whatever space the points are in (page points for saving, pixels on screen).

import { simplify, smoothCurve, spanRect } from "./geometry";
import type { Mark, Pt } from "./marks";

type Ink = Extract<Mark, { kind: "ink" }>;

/** How wide a stroke chosen as `width` is drawn at a pressure of 0..1 (0.5 is the chosen width). */
export const pressWidth = (width: number, p: number) => width * (0.35 + 1.3 * Math.max(0, Math.min(1, p)));

/** A pen that reports one pressure all along has no pressure to follow (a plain stroke is smaller). */
export const varies = (press: number[]) => press.length > 1 && Math.max(...press) - Math.min(...press) > 0.04;

/** `simplify` for a stroke with pressure: also keeps the points where the pressure has changed. */
export function simplifyPress(pts: Pt[], press: number[], tol: number): { pts: Pt[]; press: number[] } {
  const kept = new Set(simplify(pts, tol));
  const out: { pts: Pt[]; press: number[] } = { pts: [], press: [] };
  let last = -1;
  pts.forEach((p, i) => {
    if (!kept.has(p) && Math.abs(press[i] - last) < 0.08) return;
    out.pts.push(p);
    out.press.push(Math.round(press[i] * 100) / 100);
    last = press[i];
  });
  return out;
}

/** The area between two round ends, as a polygon that always turns the same way (so overlaps fill). */
function segment(a: Pt, b: Pt, ra: number, rb: number): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!len) return [];
  const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  return [
    [a[0] + nx * ra, a[1] + ny * ra],
    [a[0] - nx * ra, a[1] - ny * ra],
    [b[0] - nx * rb, b[1] - ny * rb],
    [b[0] + nx * rb, b[1] + ny * rb],
  ];
}

function disc([x, y]: Pt, r: number): Pt[] {
  return Array.from({ length: 12 }, (_, i): Pt => [x + r * Math.cos((i * Math.PI) / 6), y + r * Math.sin((i * Math.PI) / 6)]);
}

/**
 * A stroke that follows its pressure, as polygons to fill together (non-zero): one per short step,
 * with a round joint at its ends and wherever it bends.
 */
export function pressPolygons(pts: Pt[], press: number[], width: number): Pt[][] {
  const r = (p: number) => pressWidth(width, p) / 2;
  if (pts.length === 1) return [disc(pts[0], r(press[0] ?? 0.5))];
  // The same smooth curve as a plain stroke, walked in short steps with the pressure in between.
  const { start, curves } = smoothCurve(pts);
  const line: { at: Pt; r: number }[] = [{ at: start, r: r(press[0]) }];
  let from = start;
  let pFrom = press[0];
  curves.forEach(([c1, c2, to], i) => {
    const last = i === curves.length - 1;
    const pTo = last ? press[press.length - 1] : (press[i + 1] + press[Math.min(i + 2, press.length - 1)]) / 2;
    const steps = pts.length < 3 ? 1 : 4;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      const at = (n: 0 | 1) => u * u * u * from[n] + 3 * u * u * t * c1[n] + 3 * u * t * t * c2[n] + t * t * t * to[n];
      line.push({ at: [at(0), at(1)], r: r(pFrom + (pTo - pFrom) * t) });
    }
    from = to;
    pFrom = pTo;
  });
  const out: Pt[][] = [disc(line[0].at, line[0].r)];
  for (let i = 1; i < line.length; i++) {
    const [a, b, c] = [line[i - 1], line[i], line[i + 1]];
    const s = segment(a.at, b.at, a.r, b.r);
    if (s.length) out.push(s);
    const turn = c ? Math.abs(Math.atan2((b.at[0] - a.at[0]) * (c.at[1] - b.at[1]) - (b.at[1] - a.at[1]) * (c.at[0] - b.at[0]), (b.at[0] - a.at[0]) * (c.at[0] - b.at[0]) + (b.at[1] - a.at[1]) * (c.at[1] - b.at[1]))) : 9;
    if (turn > 0.12) out.push(disc(b.at, b.r));
  }
  return out;
}

const n2 = (v: number) => Math.round(v * 100) / 100;
/** Polygons as SVG path data, `map` turning page points into screen points. */
export const polygonsPath = (polys: Pt[][], map: (p: Pt) => Pt = (p) => p): string =>
  polys.map((poly) => "M" + poly.map((p) => map(p).map(n2).join(" ")).join("L") + "Z").join("");

/** A pressure stroke still being drawn: each new point adds its own step, nothing is drawn again. */
export function livePress(width: number, map: (p: Pt) => Pt = (p) => p): (pts: Pt[], press: number[]) => string {
  let d = "";
  let done = 0;
  return (pts, press) => {
    for (; done < pts.length; done++) {
      const r = pressWidth(width, press[done]) / 2;
      const polys = [disc(pts[done], r)];
      if (done) polys.push(segment(pts[done - 1], pts[done], pressWidth(width, press[done - 1]) / 2, r));
      d += polygonsPath(polys.filter((p) => p.length), map);
    }
    return d;
  };
}

// ---- shapes ----

/** What a freehand stroke was meant to be. */
export type Shape = { kind: "line" | "rect" | "ellipse"; a: Pt; b: Pt } | { kind: "polygon"; pts: Pt[] };

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The line, box, circle or polygon a freehand stroke looks like; null when it looks like none. */
export function shapeOf(pts: Pt[]): Shape | null {
  if (pts.length < 3) return null;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  if (len < 24) return null;
  const [first, last] = [pts[0], pts[pts.length - 1]];
  const chord = dist(first, last);
  if (chord > len * 0.93) {
    // Nearly level or upright lines become exactly so.
    const [dx, dy] = [Math.abs(last[0] - first[0]), Math.abs(last[1] - first[1])];
    const b: Pt = dy < dx * 0.07 ? [last[0], first[1]] : dx < dy * 0.07 ? [first[0], last[1]] : last;
    return { kind: "line", a: first, b };
  }
  if (chord > len * 0.2) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const r = spanRect([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]);
  if (r.w < 8 || r.h < 8) return null;
  const mean = (f: (p: Pt) => number) => pts.reduce((s, p) => s + f(p), 0) / pts.length;
  const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2];
  const round = mean((p) => Math.abs(Math.hypot((p[0] - cx) / (r.w / 2), (p[1] - cy) / (r.h / 2)) - 1));
  const boxy = mean((p) => Math.min(Math.abs(p[0] - r.x), Math.abs(p[0] - r.x - r.w), Math.abs(p[1] - r.y), Math.abs(p[1] - r.y - r.h))) / Math.min(r.w, r.h);
  // Nearly equal sides were meant to be equal: a circle, a square.
  const even = Math.abs(r.w - r.h) < Math.max(r.w, r.h) * 0.14;
  const side = (r.w + r.h) / 2;
  const box = even ? { x: cx - side / 2, y: cy - side / 2, w: side, h: side } : r;
  const ends = { a: [box.x, box.y] as Pt, b: [box.x + box.w, box.y + box.h] as Pt };
  if (round < 0.1 && round < boxy * 2.2) return { kind: "ellipse", ...ends };
  if (boxy < 0.045) return { kind: "rect", ...ends };
  // Corners: the closed stroke without its small wobbles, opened at the point farthest from its start.
  let far = 0;
  pts.forEach((p, i) => dist(p, first) > dist(pts[far], first) && (far = i));
  const tol = Math.hypot(r.w, r.h) * 0.08;
  const turned = simplify([...pts.slice(far), ...pts.slice(1, far + 1)], tol).slice(0, -1);
  const corners = turned.filter((p, i) => dist(p, turned[(i + 1) % turned.length]) > tol);
  return corners.length >= 3 && corners.length <= 6 ? { kind: "polygon", pts: corners } : null;
}

// ---- eraser ----

function nearPath(p: Pt, path: Pt[], tol: number): boolean {
  if (path.length === 1) return dist(p, path[0]) <= tol;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    if (dist(p, [a[0] + t * dx, a[1] + t * dy]) <= tol) return true;
  }
  return false;
}

/**
 * `m` without the parts an eraser of radius `tol` passed over along `path`: the same mark when it
 * was missed, null when nothing is left.
 */
export function cutInk(m: Ink, path: Pt[], tol: number): Ink | null {
  const reach = tol + m.width / 2;
  const paths: Pt[][] = [];
  const press: number[][] = [];
  let hit = false;
  m.paths.forEach((pts, k) => {
    const pr = m.press?.[k];
    if (pts.length === 1) {
      if (nearPath(pts[0], path, reach)) hit = true;
      else {
        paths.push(pts);
        if (pr) press.push(pr);
      }
      return;
    }
    // Finely spaced points along the drawn curve, so the cut is where the eraser was.
    const step = Math.max(0.5, tol / 3);
    const { start, curves } = smoothCurve(pts);
    const fine: Pt[] = [start];
    const finePr: number[] = [pr?.[0] ?? 0.5];
    let from = start;
    curves.forEach(([c1, c2, to], i) => {
      const steps = Math.max(2, Math.min(200, Math.ceil((dist(from, c1) + dist(c1, c2) + dist(c2, to)) / step)));
      const [pa, pb] = [pr?.[i] ?? 0.5, pr?.[Math.min(i + 1, pr.length - 1)] ?? 0.5];
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const u = 1 - t;
        const at = (n: 0 | 1) => u * u * u * from[n] + 3 * u * u * t * c1[n] + 3 * u * t * t * c2[n] + t * t * t * to[n];
        fine.push([at(0), at(1)]);
        finePr.push(pa + (pb - pa) * t);
      }
      from = to;
    });
    const gone = fine.map((p) => nearPath(p, path, reach));
    if (!gone.includes(true)) {
      paths.push(pts);
      if (pr) press.push(pr);
      return;
    }
    hit = true;
    let run: Pt[] = [];
    let runPr: number[] = [];
    const flush = () => {
      // Crumbs shorter than the stroke is wide are erased too.
      if (run.length > 1 && dist(run[0], run[run.length - 1]) + (run.length - 2) * step * 0.5 > m.width) {
        if (pr) {
          const s = simplifyPress(run, runPr, 0.15);
          paths.push(s.pts);
          press.push(s.press);
        } else paths.push(simplify(run, 0.15));
      }
      run = [];
      runPr = [];
    };
    fine.forEach((p, i) => {
      if (gone[i]) flush();
      else {
        run.push(p);
        runPr.push(finePr[i]);
      }
    });
    flush();
  });
  if (!hit) return m;
  if (!paths.length) return null;
  return { ...m, paths, ...(m.press ? { press } : {}) };
}
