import { PDFDocument } from "pdf-lib";
import { move, normalize, remove, shift, writeOutline, type Entry } from "../../src/tools/outlineEdit";
import { openPdf } from "../../src/pdf/openPdf";
import { flattenOutline } from "../../src/reader/outline";

const e = (title: string, depth: number, page = 1): Entry => ({ title, page, depth });
const names = (l: Entry[]) => l.map((x) => "  ".repeat(x.depth) + x.title);

test("list edits keep a tree", () => {
  const l = [e("A", 0), e("A1", 1), e("A2", 1), e("B", 0), e("B1", 1)];
  expect(normalize([e("x", 2), e("y", 3)]).map((x) => x.depth)).toEqual([0, 1]);
  expect(names(move(l, 3, -1).items)).toEqual(["B", "  B1", "A", "  A1", "  A2"]);
  expect(names(move(l, 0, 1).items)).toEqual(["B", "  B1", "A", "  A1", "  A2"]);
  expect(move(l, 1, -1).items).toBe(l); // first child can't leave its parent this way
  expect(names(move(l, 1, 1).items)).toEqual(["A", "  A2", "  A1", "B", "  B1"]);
  expect(names(shift(l, 3, 1))).toEqual(["A", "  A1", "  A2", "  B", "    B1"]);
  expect(shift(l, 0, 1)).toBe(l);
  expect(names(shift(l, 2, -1))).toEqual(["A", "  A1", "A2", "B", "  B1"]);
  expect(names(remove(l, 0))).toEqual(["A1", "A2", "B", "  B1"]);
});

test("written contents read back in pdf.js with their pages and levels", async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 4; i++) pdf.addPage();
  writeOutline(pdf, [e("مقدمة", 0, 1), e("الفصل الأول", 0, 2), e("1.1 Intro", 1, 3), e("Bad page", 0, 9), e("الخاتمة", 0, 4)]);
  const doc = await openPdf(await pdf.save());
  // Each entry points at the top of its A4 page (an XYZ destination), which the reader lands on.
  const top = 841.89;
  expect(await flattenOutline(doc)).toEqual([
    { title: "مقدمة", page: 1, depth: 0, top },
    { title: "الفصل الأول", page: 2, depth: 0, top },
    { title: "1.1 Intro", page: 3, depth: 1, top },
    { title: "الخاتمة", page: 4, depth: 0, top },
  ]);
  writeOutline(pdf, []);
  expect(await (await openPdf(await pdf.save())).getOutline()).toBeNull();
});
