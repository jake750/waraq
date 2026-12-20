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

import { mergeOutlines, readOutline } from "../../src/tools/outlineEdit";
import { PDFDict, PDFHexString, PDFName } from "pdf-lib";

test("a document's own contents are read back with pages and depths", async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 4; i++) pdf.addPage([200, 200]);
  writeOutline(pdf, [e("One", 0, 1), e("One a", 1, 2), e("Two", 0, 4)]);
  const back = readOutline(await PDFDocument.load(await pdf.save()));
  expect(back).toEqual([e("One", 0, 1), e("One a", 1, 2), e("Two", 0, 4)]);
});

test("named destinations and GoTo actions find their page", async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage([200, 200]);
  const ctx = pdf.context;
  const page3 = pdf.getPage(2).ref;
  pdf.catalog.set(PDFName.of("Dests"), ctx.obj({ third: [page3, PDFName.of("Fit")] }));
  const item = ctx.obj({ Title: PDFHexString.fromText("Named"), A: { S: "GoTo", D: PDFName.of("third") } }) as PDFDict;
  const web = ctx.obj({ Title: PDFHexString.fromText("Web"), A: { S: "URI" } }) as PDFDict;
  const root = ctx.obj({ Type: "Outlines" }) as PDFDict;
  const rootRef = ctx.register(root);
  const a = ctx.register(item);
  const b = ctx.register(web);
  item.set(PDFName.of("Next"), b);
  root.set(PDFName.of("First"), a);
  pdf.catalog.set(PDFName.of("Outlines"), rootRef);
  expect(readOutline(pdf)).toEqual([e("Named", 0, 3)]);
});

test("merged contents: an entry per file with its own contents under it", () => {
  const files = [
    { title: "a", start: 1, outline: [e("Intro", 0, 1), e("End", 0, 3)] },
    { title: "b", start: 4, outline: [e("Only", 0, 2)], keep: [1, 0] },
  ];
  expect(mergeOutlines(files, true)).toEqual([e("a", 0, 1), e("Intro", 1, 1), e("End", 1, 3), e("b", 0, 4), e("Only", 1, 4)]);
  expect(mergeOutlines(files, false).map((x) => [x.title, x.page, x.depth])).toEqual([["Intro", 1, 0], ["End", 3, 0], ["Only", 4, 0]]);
  // A chapter whose page was left out is dropped.
  expect(mergeOutlines([{ title: "c", start: 1, outline: [e("Gone", 0, 5)], keep: [0] }], true)).toEqual([e("c", 0, 1)]);
});
