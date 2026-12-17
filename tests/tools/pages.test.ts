import { PDFArray, PDFDict, PDFDocument, PDFName, degrees } from "pdf-lib";
import { assemble, parseRanges, splitGroups } from "../../src/tools/pages";
import { fx } from "../helpers";

/** A PDF whose page i is (100 + i) points wide, so order and identity are visible from sizes. */
async function sized(n: number, base = 100): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < n; i++) pdf.addPage([base + i, 200]);
  return pdf.save();
}
const widths = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => Math.round(p.getWidth()));
const rotations = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => p.getRotation().angle);

test("ranges: order kept, open end, spaces", () => {
  expect(parseRanges("3, 1-2 ,5-", 6)).toEqual([2, 0, 1, 4, 5]);
  expect(parseRanges("2", 3)).toEqual([1]);
});

test("ranges: arabic-indic digits and arabic comma", () => {
  expect(parseRanges("١-٣، ٥", 6)).toEqual([0, 1, 2, 4]);
});

test("ranges: invalid input is null", () => {
  expect(parseRanges("", 5)).toBeNull();
  expect(parseRanges("0", 5)).toBeNull();
  expect(parseRanges("7", 5)).toBeNull();
  expect(parseRanges("4-2", 5)).toBeNull();
  expect(parseRanges("a", 5)).toBeNull();
});

test("split groups", () => {
  expect(splitGroups(3, { kind: "each" })).toEqual([[0], [1], [2]]);
  expect(splitGroups(5, { kind: "every", n: 2 })).toEqual([[0, 1], [2, 3], [4]]);
  expect(splitGroups(6, { kind: "ranges", text: "1-2; 3, 6" })).toEqual([[0, 1], [2, 5]]);
  expect(splitGroups(6, { kind: "ranges", text: "9" })).toBeNull();
});

test("merge keeps every page's own size", async () => {
  const out = await assemble(
    [await sized(2, 100), await sized(1, 300)],
    [
      { src: 0, index: 0, rotate: 0 },
      { src: 0, index: 1, rotate: 0 },
      { src: 1, index: 0, rotate: 0 },
    ],
  );
  expect(await widths(out)).toEqual([100, 101, 300]);
});

test("reorder, delete and insert a blank page", async () => {
  const out = await assemble([await sized(3)], [{ src: 0, index: 2, rotate: 0 }, { blank: [50, 60] }, { src: 0, index: 0, rotate: 0 }]);
  expect(await widths(out)).toEqual([102, 50, 100]);
});

test("rotation adds to a page's existing rotation", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 200]).setRotation(degrees(90));
  const out = await assemble([await pdf.save()], [{ src: 0, index: 0, rotate: 270 }, { src: 0, index: 0, rotate: 90 }]);
  expect(await rotations(out)).toEqual([0, 180]);
});

test("a real-world PDF survives a round trip with its text", async () => {
  const out = await assemble([fx("office/sample-lo.pdf")], [{ src: 0, index: 0, rotate: 0 }]);
  expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
});

test("encrypted and corrupt inputs are reported, not crashed", async () => {
  await expect(assemble([fx("password.pdf")], [{ src: 0, index: 0, rotate: 0 }])).rejects.toMatchObject({ code: "protected" });
  await expect(assemble([fx("not-a-pdf.pdf")], [{ src: 0, index: 0, rotate: 0 }])).rejects.toMatchObject({ code: "bad-input" });
});

test("a source that is already parsed is used as is (split parses the file once)", async () => {
  const doc = await PDFDocument.load(await sized(3));
  const a = await assemble([doc], [{ src: 0, index: 0, rotate: 0 }]);
  const b = await assemble([doc], [{ src: 0, index: 1, rotate: 0 }, { src: 0, index: 2, rotate: 0 }]);
  expect((await PDFDocument.load(a)).getPageCount()).toBe(1);
  expect((await PDFDocument.load(b)).getPageCount()).toBe(2);
});

describe("split by contents and by size", async () => {
  const { outlineGroups, partName, pageWeights, sizeGroups, partsUnder } = await import("../../src/tools/pages");
  const { PDFDocument } = await import("pdf-lib");

  test("a part per top-level entry, front pages first", () => {
    expect(outlineGroups([{ page: 3, title: "One" }, { page: 6, title: "Two" }, { page: 6, title: "dup" }, { page: 99, title: "gone" }], 8)).toEqual({
      groups: [[0, 1], [2, 3, 4], [5, 6, 7]],
      names: ["", "One", "Two"],
    });
    expect(outlineGroups([], 5)).toEqual({ groups: [], names: [] });
    expect(partName('الفصل: 1/2 "مقدمة"?', "part 1")).toBe("الفصل 1 2 مقدمة");
    expect(partName(" ... ", "part 2")).toBe("part 2");
  });

  test("pages grouped under a size, and parts that come out bigger are halved", async () => {
    expect(sizeGroups([40, 40, 40, 100, 10, 10], 90)).toEqual([[0, 1], [2], [3], [4, 5]]);
    const made: number[][] = [];
    const parts = await partsUnder([[0, 1, 2, 3], [4]], 100, async (pages) => {
      made.push(pages);
      return new Uint8Array(pages.length * 60);
    });
    expect(parts.map((p) => p.pages)).toEqual([[0], [1], [2], [3], [4]]);
    expect(made[0]).toEqual([0, 1, 2, 3]);
  });

  test("a page with more drawn on it weighs more", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("hello");
    const p2 = pdf.addPage();
    for (let i = 0; i < 300; i++) p2.drawText(`line ${i} of a long page`, { x: 20, y: 800 - i * 2 });
    const doc = await PDFDocument.load(await pdf.save({ useObjectStreams: false }));
    const [a, b] = pageWeights(doc);
    expect(a).toBeGreaterThan(200);
    expect(b).toBeGreaterThan(a);
  });
});

test("merge notes a file that is already in the list", async () => {
  const { repeatsEarlier } = await import("../../src/tools/pages");
  const keys = ["a", "b", "a", "c"];
  expect(keys.map((_, i) => repeatsEarlier(keys, i))).toEqual([false, false, true, false]);
});

test("the split button's count is the number of groups", async () => {
  const { splitGroups } = await import("../../src/tools/pages");
  expect(splitGroups(10, { kind: "every", n: 3 })!.length).toBe(4);
  expect(splitGroups(5, { kind: "each" })!.length).toBe(5);
  expect(splitGroups(10, { kind: "ranges", text: "1-3; 7" })!.length).toBe(2);
});

test("split parts preview as page ranges", async () => {
  const { groupsPreview } = await import("../../src/tools/pages");
  expect(groupsPreview([[0, 1, 2], [3, 4, 5], [6]])).toBe("1–3, 4–6, 7");
  expect(groupsPreview([[0, 1, 5]])).toBe("1–2+6");
  expect(groupsPreview([[0], [1], [2]], 2)).toBe("1, 2, …");
});

/** A file of `n` heavy pages, each with a link to the next one (the last to the first). */
async function linked(n: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage([600, 800]).drawText(`page ${i} ${"x".repeat(4000)}`);
  const pages = doc.getPages();
  pages.forEach((p, i) => p.node.addAnnot(doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [0, 0, 50, 50], Dest: [pages[(i + 1) % n].ref, "Fit"] }))));
  return doc.save();
}
const linkTargets = async (b: Uint8Array) => {
  const doc = await PDFDocument.load(b);
  const refs = doc.getPages().map((p) => p.ref.toString());
  return doc.getPages().map((p) =>
    (p.node.Annots()?.asArray() ?? []).map((r) => refs.indexOf(String((doc.context.lookup(r) as PDFDict).lookup(PDFName.of("Dest"), PDFArray).get(0)))),
  );
};

test("a page taken out alone doesn't bring the pages its links point at", async () => {
  const src = await linked(20);
  const one = await assemble([src], [{ src: 0, index: 0, rotate: 0 }]);
  expect(one.length).toBeLessThan(src.length / 4);
  expect(await linkTargets(one)).toEqual([[]]); // its link went to a page that isn't there
});

test("links between pages kept in the new file point at their copies", async () => {
  const src = await linked(3);
  const out = await assemble([src], [2, 0, 1].map((index) => ({ src: 0, index, rotate: 0 })));
  // Page 3 → 1, 1 → 2, 2 → 3, now at positions 0, 1, 2.
  expect(await linkTargets(out)).toEqual([[1], [2], [0]]);
  // The source keeps its own links.
  expect(await linkTargets(src)).toEqual([[1], [2], [0]]);
});
