import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { extractImages, unpredict } from "../../src/tools/images";

const jpg = new Uint8Array(readFileSync("fixtures/office/sample.jpg"));

test("PNG row filters are undone", () => {
  // Two rows of 2 grey pixels: Sub (1) then Up (2).
  const data = new Uint8Array([1, 10, 5, 2, 1, 1]);
  expect([...unpredict(data, 2, 1)]).toEqual([10, 15, 11, 16]);
});

test("photos come out byte for byte, other pictures as PNG with transparency, each once", async () => {
  const pdf = await PDFDocument.create();
  const photo = await pdf.embedJpg(jpg);
  // A 20×20 red picture, half transparent, stored the way pdf-lib stores PNGs.
  const ctx = pdf.context;
  const px = new Uint8Array(20 * 20 * 3).map((_, i) => (i % 3 === 0 ? 255 : 0));
  const alpha = new Uint8Array(20 * 20).fill(128);
  const smask = ctx.register(ctx.flateStream(alpha, { Type: "XObject", Subtype: "Image", Width: 20, Height: 20, ColorSpace: "DeviceGray", BitsPerComponent: 8 }));
  const img = ctx.register(ctx.flateStream(px, { Type: "XObject", Subtype: "Image", Width: 20, Height: 20, ColorSpace: "DeviceRGB", BitsPerComponent: 8, SMask: smask }));
  for (let i = 0; i < 2; i++) {
    const page = pdf.addPage([300, 300]);
    page.drawImage(photo, { x: 0, y: 0, width: 100, height: 100 });
    page.node.newXObject("Im", img);
  }
  let seen: Uint8ClampedArray | null = null;
  const { images, skipped } = await extractImages(await pdf.save(), async (rgba) => {
    seen = rgba;
    return new Uint8Array([1]);
  });
  expect(skipped).toBe(0);
  expect(images.map((i) => i.ext).sort()).toEqual(["jpg", "png"]);
  expect(images.find((i) => i.ext === "jpg")!.bytes).toEqual(jpg);
  expect([...seen!.slice(0, 4)]).toEqual([255, 0, 0, 128]);
});

test("the same photo embedded twice is taken once, with its page; other pages can be left out", async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) {
    // Embedded anew each time: three separate copies of the same bytes.
    const img = await pdf.embedJpg(jpg);
    pdf.addPage([200, 200]).drawImage(img, { x: 0, y: 0, width: 100, height: 100 });
  }
  const bytes = await pdf.save();
  const all = await extractImages(bytes, async () => new Uint8Array());
  expect(all.images.map((i) => i.page)).toEqual([1]);
  expect(all.repeats).toBe(2);
  const later = await extractImages(bytes, async () => new Uint8Array(), 16, { pages: [2] });
  expect(later.images.map((i) => i.page)).toEqual([3]);
});
