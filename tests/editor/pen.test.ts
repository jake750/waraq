import { PDFDocument } from "pdf-lib";
import { expect, test } from "vitest";
import { importAnnots } from "../../src/editor/annots";
import { DraftStore } from "../../src/editor/drafts";
import { emptyHistory, historyReduce } from "../../src/editor/history";
import type { Mark, Pt } from "../../src/editor/marks";
import { cutInk, livePress, pressPolygons, pressWidth, shapeOf, simplifyPress, varies } from "../../src/editor/pen";
import { writeMarks } from "../../src/editor/write";
import { editorFonts } from "../../src/editor/fonts";

const wobble = (i: number) => Math.sin(i * 2.3) * 0.8;
const along = (from: Pt, to: Pt, n = 20): Pt[] => Array.from({ length: n }, (_, i): Pt => [from[0] + ((to[0] - from[0]) * i) / n + wobble(i), from[1] + ((to[1] - from[1]) * i) / n + wobble(i + 5)]);
const loop = (...c: Pt[]): Pt[] => [...c.flatMap((p, i) => along(p, c[(i + 1) % c.length])), c[0]];
type Ink = Extract<Mark, { kind: "ink" }>;
const ink = (paths: Pt[][], press?: number[][]): Ink => ({ id: "a", page: 0, kind: "ink", paths, color: [0, 0, 0], width: 2, ...(press ? { press } : {}) });

test("the middle pressure draws the chosen width, harder is wider", () => {
  expect(pressWidth(4, 0.5)).toBeCloseTo(4);
  expect(pressWidth(4, 1)).toBeGreaterThan(pressWidth(4, 0.1) * 2);
  expect(varies([0.5, 0.5, 0.5])).toBe(false);
  expect(varies([0.2, 0.6])).toBe(true);
});

test("a pressure stroke's polygons all turn the same way, so overlaps never leave holes", () => {
  const pts: Pt[] = [[0, 0], [30, 5], [10, 20], [40, 40], [0, 10]];
  for (const poly of pressPolygons(pts, [0.1, 0.9, 0.3, 1, 0.2], 6)) {
    const area = poly.reduce((s, p, i) => s + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0);
    expect(area).toBeGreaterThan(0);
  }
  expect(pressPolygons([[5, 5]], [0.5], 4)).toHaveLength(1);
});

test("simplifying keeps the points where the pressure changes", () => {
  const pts = Array.from({ length: 11 }, (_, i): Pt => [i * 10, 0]);
  const s = simplifyPress(pts, pts.map((_, i) => i / 10), 0.5);
  expect(s.pts).toHaveLength(11);
  expect(simplifyPress(pts, pts.map(() => 0.5), 0.5).pts).toHaveLength(2);
});

test("a live pressure stroke only ever grows", () => {
  const live = livePress(3);
  const a = live([[0, 0], [5, 5]], [0.3, 0.5]);
  expect(live([[0, 0], [5, 5], [9, 5]], [0.3, 0.5, 0.6]).startsWith(a)).toBe(true);
});

test("shapes are recognised from shaky strokes", () => {
  expect(shapeOf(along([0, 0], [200, 4]))).toMatchObject({ kind: "line", a: [expect.any(Number), expect.any(Number)] });
  const circle = Array.from({ length: 41 }, (_, i): Pt => [100 + 50 * Math.cos((i / 40) * 6.283) + wobble(i), 100 + 52 * Math.sin((i / 40) * 6.283) + wobble(i + 3)]);
  const c = shapeOf(circle);
  expect(c?.kind).toBe("ellipse");
  if (c?.kind === "ellipse") expect(c.b[0] - c.a[0]).toBeCloseTo(c.b[1] - c.a[1]); // a true circle
  expect(shapeOf(loop([0, 0], [160, 0], [160, 80], [0, 80]))?.kind).toBe("rect");
  const tri = shapeOf(loop([0, 0], [140, 0], [70, 110]));
  expect(tri?.kind === "polygon" && tri.pts.length).toBe(3);
  const kite = shapeOf(loop([80, 0], [160, 80], [80, 160], [0, 80]));
  expect(kite?.kind === "polygon" && kite.pts.length).toBe(4);
});

test("handwriting is not a shape", () => {
  const wave = Array.from({ length: 60 }, (_, i): Pt => [i * 2, 20 * Math.sin(i / 3)]);
  expect(shapeOf(wave)).toBeNull();
  expect(shapeOf([[0, 0], [3, 1], [4, 2]])).toBeNull();
});

test("the eraser cuts a stroke in two and leaves the rest where it was", () => {
  const line = ink([[[0, 0], [50, 0], [100, 0]]]);
  const cut = cutInk(line, [[50, -10], [50, 10]], 5)!;
  expect(cut.paths).toHaveLength(2);
  expect(Math.max(...cut.paths[0].map((p) => p[0]))).toBeLessThan(45);
  expect(Math.min(...cut.paths[1].map((p) => p[0]))).toBeGreaterThan(55);
  expect(cutInk(line, [[50, 40]], 5)).toBe(line);
  expect(cutInk(line, [[-10, 0], [110, 0]], 5)).toBeNull();
});

test("a cut pressure stroke keeps one pressure per point", () => {
  const cut = cutInk(ink([[[0, 0], [50, 0], [100, 0]]], [[0.1, 0.5, 0.9]]), [[50, 0]], 5)!;
  expect(cut.press!.map((p) => p.length)).toEqual(cut.paths.map((p) => p.length));
  expect(cut.press![0][0]).toBeLessThan(cut.press![1].at(-1)!);
});

test("erasing parts and whole marks is one undo step", () => {
  const h = historyReduce(emptyHistory, { type: "addMany", marks: [ink([[[0, 0], [9, 9]]]), { ...ink([[[1, 1]]]), id: "b" }] });
  const e = historyReduce(h, { type: "erase", ids: ["b"], marks: [ink([[[0, 0], [4, 4]]])] });
  expect(e.present).toHaveLength(1);
  expect(historyReduce(e, { type: "undo" }).present).toBe(h.present);
});

test("pressure survives saving and opening again", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]);
  const m = ink([[[10, 10], [50, 60], [90, 20]]], [[0.2, 0.8, 0.4]]);
  const out = await writeMarks(await pdf.save(), [m], await editorFonts([m]).catch(() => ({}) as never), { flatten: false, colorNames: {} });
  const back = (await importAnnots(out)).marks[0] as Ink;
  expect(back.press).toEqual(m.press);
  expect(back.paths).toEqual(m.paths);
});

test("a file attached to a note comes back whole from a draft", async () => {
  const mem = new Map<string, unknown>();
  const kv = { get: async <T,>(k: string) => mem.get(k) as T | undefined, set: async (k: string, v: unknown) => void mem.set(k, JSON.parse(JSON.stringify(v))) };
  const s = new DraftStore(kv);
  const bytes = new Uint8Array([0, 255, 7]);
  await s.put("k", [{ id: "n", page: 0, kind: "note", at: [0, 0], text: "", color: [0, 0, 0], file: { name: "a.bin", bytes } }], {});
  const n = (await s.get("k"))!.marks[0];
  expect(n.kind === "note" && n.file!.bytes).toEqual(bytes);
});
