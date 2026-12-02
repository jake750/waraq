import { readFileSync } from "node:fs";
import { OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { imageQuads } from "../../src/reader/pageImages";

const list = (...ops: [number, unknown[]][]) => ({ fnArray: ops.map((o) => o[0]), argsArray: ops.map((o) => o[1]) });
const BASE = [1, 0, 0, -1, 0, 100]; // a 100 x 100 page, y up
const round = (q: number[]) => q.map((v) => Math.round(v * 1000) / 1000);

test("finds a picture through save, transform and forms", () => {
  const q = imageQuads(
    list([OPS.save, []], [OPS.paintFormXObjectBegin, [[1, 0, 0, 1, 10, 10], null]], [OPS.transform, [20, 0, 0, 30, 0, 0]], [OPS.paintImageXObject, ["a", 1, 1]], [OPS.paintFormXObjectEnd, []], [OPS.restore, []]),
    BASE,
    100,
    100,
  );
  expect(round(q)).toEqual([0.1, 0.9, 0.3, 0.9, 0.1, 0.6]);
});

test("a picture in a transparency group is where it is drawn", () => {
  const q = imageQuads(
    list([OPS.beginGroup, [{ bbox: [50, 50, 90, 90] }]], [OPS.transform, [40, 0, 0, 40, 50, 50]], [OPS.paintImageXObject, ["a", 1, 1]], [OPS.endGroup, [{}]]),
    BASE,
    100,
    100,
  );
  expect(round(q)).toEqual([0.5, 0.5, 0.9, 0.5, 0.5, 0.1]);
});

test("leaves out soft-mask pictures and what is clipped away", () => {
  const img: [number, unknown[]] = [OPS.paintImageXObject, ["a", 1, 1]];
  const q = imageQuads(
    list(
      [OPS.beginGroup, [{ smask: {} }]],
      [OPS.transform, [40, 0, 0, 40, 0, 0]],
      img,
      [OPS.endGroup, [{}]],
      [OPS.eoClip, []],
      [OPS.constructPath, [OPS.endPath, [null], [0, 0, 50, 50]]],
      [OPS.transform, [100, 0, 0, 100, 0, 0]],
      img,
    ),
    BASE,
    100,
    100,
  );
  expect(round(q)).toEqual([0, 0.5, 0.5, 0.5, 0, 1]);
});

test("counts every copy of a repeated picture", () => {
  const q = imageQuads(list([OPS.paintImageXObjectRepeat, ["a", 10, 10, [0, 0, 50, 50]]]), BASE, 100, 100);
  expect(q).toHaveLength(12);
});

test("pdf.js still keeps the operators where drawnImages reads them", () => {
  const src = readFileSync("node_modules/pdfjs-dist/legacy/build/pdf.mjs", "utf8");
  expect(src).toContain("this._internalRenderTask = internalRenderTask");
  expect(src).toMatch(/class InternalRenderTask[\s\S]*?this\.operatorList = operatorList/);
});
