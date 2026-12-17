import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { imagesToPdf } from "../../src/convert/imagesToPdf";

const office = (n: string) => new Uint8Array(readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "office", n)));

test("two images become two pages", async () => {
  const out = await imagesToPdf(
    [
      { bytes: office("sample.png"), fmt: "png" },
      { bytes: office("sample.jpg"), fmt: "jpg" },
    ],
    { size: "A4", landscape: false, marginMm: 10, fit: "page" },
  );
  const doc = await PDFDocument.load(out);
  expect(doc.getPageCount()).toBe(2);
  const { width, height } = doc.getPage(0).getSize();
  expect(Math.round(width)).toBe(595);
  expect(Math.round(height)).toBe(842);
});

test("fit to image: the page is the image size (96 dpi → pt)", async () => {
  const out = await imagesToPdf([{ bytes: office("sample.png"), fmt: "png" }], { size: "A4", landscape: false, marginMm: 0, fit: "image" });
  const { width, height } = (await PDFDocument.load(out)).getPage(0).getSize();
  expect(Math.round(width)).toBe(300); // 400 px × 0.75
  expect(Math.round(height)).toBe(225);
});

test("landscape A4", async () => {
  const out = await imagesToPdf([{ bytes: office("sample.jpg"), fmt: "jpg" }], { size: "A4", landscape: true, marginMm: 10, fit: "page" });
  const { width } = (await PDFDocument.load(out)).getPage(0).getSize();
  expect(Math.round(width)).toBe(842);
});

test("a picture claiming more pixels than the app can decode is refused before decoding", async () => {
  const { imagePixels, MAX_IMAGE_PIXELS } = await import("../../src/convert/imagesToPdf");
  expect(imagePixels(office("sample.png"), "png")).toBeGreaterThan(0);
  // A PNG header that says 60 000 × 60 000, with nothing behind it.
  const bomb = new Uint8Array(33);
  bomb.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0xea, 0x60, 0, 0, 0xea, 0x60, 8, 6]);
  expect(imagePixels(bomb, "png")).toBe(3_600_000_000);
  expect(3_600_000_000).toBeGreaterThan(MAX_IMAGE_PIXELS);
  await expect(imagesToPdf([{ bytes: bomb, fmt: "png" }], { size: "A4", landscape: false, marginMm: 0, fit: "page" })).rejects.toMatchObject({ code: "too-large" });
  // A JPEG frame header (SOF0) is read the same way: 2 × 3 pixels.
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 3, 0, 2, 3]);
  expect(imagePixels(jpg, "jpg")).toBe(6);
  expect(imagePixels(new Uint8Array([1, 2, 3]), "jpg")).toBe(null);
});
