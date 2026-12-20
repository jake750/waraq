import { PDFDocument } from "pdf-lib";
import { PDFName, PDFRawStream } from "pdf-lib";
import { compressPdf, dedupeStreams, flatePixels, unpredictPng, type EncodePixels, type Reencode } from "../../src/tools/compress";
import { fx } from "../helpers";

async function withJpeg(copies: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const img = await pdf.embedJpg(fx("office/sample.jpg"));
  for (let i = 0; i < copies; i++) pdf.addPage([400, 400]).drawImage(img, { x: 0, y: 0, width: 400, height: 400 });
  return pdf.save({ useObjectStreams: false });
}

const shrink: Reencode = async (_jpeg, _maxDim, _q) => ({ bytes: new Uint8Array(64), width: 10, height: 10 });
const noGain: Reencode = async () => null;

test("re-encodes JPEG images smaller and keeps pages", async () => {
  const input = await withJpeg(2);
  const r = await compressPdf(input, { maxDim: 1600, quality: 0.7 }, { jpeg: shrink });
  expect(r.smaller).toBe(true);
  expect(r.after).toBeLessThan(r.before);
  expect(r.before).toBe(input.length);
  expect((await PDFDocument.load(r.bytes)).getPageCount()).toBe(2);
});

test("never reports a larger file as smaller", async () => {
  const tight = await (await PDFDocument.create()).save({ useObjectStreams: true });
  const r = await compressPdf(tight, { maxDim: 1600, quality: 0.7 }, { jpeg: noGain });
  expect(r.after).toBeGreaterThanOrEqual(0);
  if (r.after >= r.before) expect(r.smaller).toBe(false);
});

test("a re-encoded image that comes out bigger is kept as it was", async () => {
  const input = await withJpeg(1);
  const bigger: Reencode = async () => ({ bytes: new Uint8Array(10_000_000), width: 10, height: 10 });
  const r = await compressPdf(input, { maxDim: 1600, quality: 0.7 }, { jpeg: bigger });
  expect(r.after).toBeLessThan(10_000_000);
});

test("protected PDFs are refused", async () => {
  await expect(compressPdf(fx("password.pdf"), { maxDim: 1600, quality: 0.7 }, { jpeg: shrink })).rejects.toMatchObject({ code: "protected" });
});

const images = (pdf: PDFDocument) => [...pdf.context.enumerateIndirectObjects()].filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype"))?.toString() === "/Image") as [unknown, PDFRawStream][];

async function withPng(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const img = await pdf.embedPng(fx("office/sample.png"));
  pdf.addPage([400, 400]).drawImage(img, { x: 0, y: 0, width: 400, height: 400 });
  return pdf.save({ useObjectStreams: false });
}

test("PNG row filters are undone (none, sub, up, average, paeth)", () => {
  // Two rows of 2 gray pixels each, 1 byte a pixel.
  expect(unpredictPng(new Uint8Array([0, 10, 20, 2, 1, 1]), 2, 1, 2)).toEqual(new Uint8Array([10, 20, 11, 21]));
  expect(unpredictPng(new Uint8Array([1, 10, 5, 3, 1, 1]), 2, 1, 2)).toEqual(new Uint8Array([10, 15, 6, 11]));
  expect(unpredictPng(new Uint8Array([4, 10, 5, 4, 1, 1]), 2, 1, 2)).toEqual(new Uint8Array([10, 15, 11, 16]));
  expect(unpredictPng(new Uint8Array([9, 0, 0]), 2, 1, 1)).toBeNull();
  expect(unpredictPng(new Uint8Array([0, 1]), 2, 1, 1)).toBeNull();
});

test("a lossless image's pixels are read, and it becomes JPEG only when that halves it", async () => {
  const input = await withPng();
  const pdf = await PDFDocument.load(input);
  const base = images(pdf).find(([, s]) => s.dict.get(PDFName.of("SMask")) || s.dict.get(PDFName.of("ColorSpace"))?.toString() === "/DeviceRGB")!;
  const px = flatePixels(base[1])!;
  expect(px.width * px.height * px.channels).toBe(px.data.length);
  const seen: number[] = [];
  const tiny: EncodePixels = async (p) => (seen.push(p.width), { bytes: new Uint8Array(32), width: p.width, height: p.height });
  const r = await compressPdf(input, { maxDim: 1600, quality: 0.7 }, { jpeg: noGain, pixels: tiny });
  if (px.width * px.height >= 40_000) {
    expect(seen.length).toBeGreaterThan(0);
    const out = images(await PDFDocument.load(r.bytes));
    expect(out.some(([, s]) => s.dict.get(PDFName.of("Filter"))?.toString() === "/DCTDecode")).toBe(true);
  }
  // A JPEG barely smaller than the lossless image is not worth the blur: kept as it was.
  const meh: EncodePixels = async (p) => ({ bytes: new Uint8Array(Math.ceil(base[1].contents.length * 0.8)), width: p.width, height: p.height });
  const kept = await compressPdf(input, { maxDim: 1600, quality: 0.7 }, { jpeg: noGain, pixels: meh });
  expect(images(await PDFDocument.load(kept.bytes)).every(([, s]) => s.dict.get(PDFName.of("Filter"))?.toString() !== "/DCTDecode")).toBe(true);
});

test("the same picture stored twice is kept once, and both pages still show it", async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 2; i++) {
    const img = await pdf.embedJpg(fx("office/sample.jpg")); // embedded anew each time: two copies
    pdf.addPage([400, 400]).drawImage(img, { x: 0, y: 0, width: 400, height: 400 });
  }
  const input = await pdf.save({ useObjectStreams: false });
  expect(images(await PDFDocument.load(input))).toHaveLength(2);
  const r = await compressPdf(input, { maxDim: 1600, quality: 0.7 }, { jpeg: noGain });
  const out = await PDFDocument.load(r.bytes);
  expect(images(out)).toHaveLength(1);
  expect(r.after).toBeLessThan(r.before);
  // Each page's XObject still points at a picture that exists.
  for (const page of out.getPages()) {
    const xo = page.node.Resources()!.lookup(PDFName.of("XObject")) as import("pdf-lib").PDFDict;
    for (const [, ref] of xo.entries()) expect(out.context.lookup(ref)).toBeInstanceOf(PDFRawStream);
  }
  expect(dedupeStreams(out.context)).toBe(0);
});

test("sameBytes compares byte for byte", async () => {
  const { sameBytes } = await import("../../src/tools/compress");
  const a = new Uint8Array(1 << 20).map((_, i) => i & 255);
  const b = a.slice();
  expect(sameBytes(a, b)).toBe(true);
  b[b.length - 1] ^= 1;
  expect(sameBytes(a, b)).toBe(false);
  expect(sameBytes(a, a.subarray(1))).toBe(false);
});

test("toRgba spreads gray and RGB pixels into opaque RGBA", async () => {
  const { toRgba } = await import("../../src/tools/compress");
  expect([...toRgba(new Uint8Array([0, 128]), 2, 1, 1)]).toEqual([0, 0, 0, 255, 128, 128, 128, 255]);
  expect([...toRgba(new Uint8Array([1, 2, 3, 250, 251, 252]), 1, 2, 3)]).toEqual([1, 2, 3, 255, 250, 251, 252, 255]);
});

test("fitWithin shrinks to the longest side and never grows", async () => {
  const { fitWithin } = await import("../../src/tools/compress");
  expect(fitWithin(6000, 8000, 1800)).toEqual({ width: 1350, height: 1800, scaled: true });
  expect(fitWithin(800, 600, 1800)).toEqual({ width: 800, height: 600, scaled: false });
  expect(fitWithin(10000, 1, 100)).toEqual({ width: 100, height: 1, scaled: true });
});

test("the re-encoder is told the picture's size from the PDF", async () => {
  const sizes: unknown[] = [];
  const spy: Reencode = async (_j, _m, _q, size) => (sizes.push(size), null);
  await compressPdf(await withJpeg(1), { maxDim: 1600, quality: 0.7 }, { jpeg: spy });
  const img = await PDFDocument.create().then((d) => d.embedJpg(fx("office/sample.jpg")));
  expect(sizes).toEqual([{ width: img.width, height: img.height }]);
});

import { dropUnreachable, maxDimFor, sizeAudit, stripExtras } from "../../src/tools/compress";

test("pictures are sized for the largest page at the chosen dpi", () => {
  expect(maxDimFor([{ width: 595, height: 842 }], 150)).toBe(1754);
  expect(maxDimFor([{ width: 720, height: 405 }, { width: 100, height: 100 }], 100)).toBe(1000);
  expect(maxDimFor([{ width: 10, height: 10 }], 150)).toBe(600);
  expect(maxDimFor([], 100)).toBe(1169);
});

test("objects nothing points to are removed, and page thumbnails with --strip", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([100, 100]);
  const orphan = pdf.context.register(pdf.context.stream("left behind"));
  const thumb = pdf.context.register(pdf.context.stream("thumbnail"));
  page.node.set(PDFName.of("Thumb"), thumb);
  expect(dropUnreachable(pdf.context)).toBeGreaterThanOrEqual(1);
  expect(pdf.context.lookup(orphan)).toBeUndefined();
  expect(pdf.context.lookup(thumb)).toBeDefined();
  stripExtras(pdf);
  dropUnreachable(pdf.context);
  expect(pdf.context.lookup(thumb)).toBeUndefined();
  expect((await PDFDocument.load(await pdf.save())).getPageCount()).toBe(1);
});

test("the size audit finds the pictures", async () => {
  const bytes = await withJpeg(1);
  const a = sizeAudit(await PDFDocument.load(bytes), bytes.length);
  expect(a.images).toBeGreaterThan(bytes.length / 2);
  expect(a.images + a.fonts + a.other).toBe(a.total);
});
