import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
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
  // sample.png is wider than tall: its paper turns to landscape so the picture isn't a strip.
  const { width, height } = doc.getPage(0).getSize();
  expect(Math.round(width)).toBe(842);
  expect(Math.round(height)).toBe(595);
});

/** A grey PNG of `w`×`h` pixels, made by hand (signature, IHDR, one IDAT, IEND). */
function png(w: number, h: number): Uint8Array {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const x of buf) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    t.copy(out, 4);
    out.writeUInt32BE(crc(t), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grey
  const rows = Buffer.alloc((w + 1) * h, 128);
  for (let y = 0; y < h; y++) rows[y * (w + 1)] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]));
}

test("a tall picture keeps portrait paper", async () => {
  const out = await imagesToPdf([{ bytes: png(30, 40), fmt: "png" }], { size: "A4", landscape: false, marginMm: 10, fit: "page" });
  const { width, height } = (await PDFDocument.load(out)).getPage(0).getSize();
  expect(width < height).toBe(true);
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
