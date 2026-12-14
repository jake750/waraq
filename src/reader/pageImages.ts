import { OPS, type RenderTask } from "pdfjs-dist";

type Matrix = ArrayLike<number>;
type Box = [number, number, number, number];
export type OpList = { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> };

const mul = (m: Matrix, n: Matrix): number[] => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const at = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const boxOf = (m: Matrix, b: ArrayLike<number>): Box => {
  const p = [at(m, b[0], b[1]), at(m, b[2], b[1]), at(m, b[0], b[3]), at(m, b[2], b[3])];
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const meet = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

/**
 * Where the pictures of a drawn page are: per picture three corners (x0,y0 x1,y1 x2,y2) of its
 * parallelogram as fractions of the canvas, the fourth completing it opposite the first. Read from
 * the page's operators, because pdf.js's own record (`recordImages`) is off for pictures inside
 * transparency groups (it misses the group's offset) and leaves out repeated and grouped ones.
 * Stencil masks (drawn with ink) don't count, nor do pictures that only shape a soft mask.
 */
export function imageQuads(ops: OpList, base: Matrix, w: number, h: number): number[] {
  const out: number[] = [];
  const page: Box = [0, 0, w, h];
  let ctm: Matrix = base;
  let clip: Box = page;
  let stack: [Matrix, Box][] = [];
  let pendingClip = false;
  /** Open groups; the ones from the first soft-mask group on are masks, not page content. */
  const groups: boolean[] = [];
  let masks = 0;
  const save = () => stack.push([ctm, clip]);
  const restore = () => {
    const s = stack.pop();
    if (s) [ctm, clip] = s;
  };
  const add = (m: Matrix) => {
    if (masks) return;
    const box = boxOf(m, [0, 0, 1, 1]);
    const seen = meet(box, clip);
    if (seen[2] - seen[0] < 1 || seen[3] - seen[1] < 1) return;
    const cut = seen.some((v, i) => Math.abs(v - box[i]) > 0.5);
    const c = cut
      ? [seen[0], seen[1], seen[2], seen[1], seen[0], seen[3]] // clipped: the part that shows
      : [...at(m, 0, 0), ...at(m, 1, 0), ...at(m, 0, 1)];
    for (let i = 0; i < 6; i += 2) out.push(c[i] / w, c[i + 1] / h);
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const a = (ops.argsArray[i] ?? []) as unknown[];
    switch (ops.fnArray[i]) {
      case OPS.save:
        save();
        break;
      case OPS.restore:
        restore();
        break;
      case OPS.transform:
        ctm = mul(ctm, a as number[]);
        break;
      case OPS.clip:
      case OPS.eoClip:
        pendingClip = true;
        break;
      case OPS.constructPath:
        if (pendingClip && a[2]) clip = meet(clip, boxOf(ctm, a[2] as number[]));
        pendingClip = false;
        break;
      case OPS.paintFormXObjectBegin:
        save();
        if (a[0]) ctm = mul(ctm, a[0] as number[]);
        if (a[1]) clip = meet(clip, boxOf(ctm, a[1] as number[]));
        break;
      case OPS.paintFormXObjectEnd:
        restore();
        break;
      case OPS.beginGroup: {
        save();
        const mask = !!(a[0] as { smask?: unknown } | undefined)?.smask;
        groups.push(mask);
        if (mask) masks++;
        break;
      }
      case OPS.endGroup:
        if (groups.pop()) masks--;
        restore();
        break;
      case OPS.beginAnnotation:
        stack = [];
        ctm = base;
        clip = page;
        save();
        if (a[2]) ctm = mul(ctm, a[2] as number[]);
        if (a[3]) ctm = mul(ctm, a[3] as number[]);
        break;
      case OPS.endAnnotation:
        restore();
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
        add(ctm);
        break;
      case OPS.paintImageXObjectRepeat: {
        const pos = a[3] as ArrayLike<number>;
        for (let k = 0; k + 1 < pos.length; k += 2) add(mul(ctm, [a[1] as number, 0, 0, a[2] as number, pos[k], pos[k + 1]]));
        break;
      }
      case OPS.paintInlineImageXObjectGroup:
        for (const e of a[1] as { transform: number[] }[]) add(mul(ctm, e.transform));
        break;
    }
  }
  return out;
}

/**
 * The pictures of a page just rendered by `task` (read it right after the render ends). `dx`, `dy`
 * (canvas pixels) say where the canvas starts on the page when it holds only a part of it.
 */
export function drawnImages(task: RenderTask, viewport: number[], ratio: number, w: number, h: number, dx = 0, dy = 0): number[] {
  // pdf.js keeps the operators it has just run on the task; asking the page again would parse it twice.
  const ops = (task as unknown as { _internalRenderTask?: { operatorList?: OpList } })._internalRenderTask?.operatorList;
  if (!ops) return [];
  const base = viewport.map((v) => v * ratio);
  base[4] -= dx;
  base[5] -= dy;
  return imageQuads(ops, base, w, h);
}
