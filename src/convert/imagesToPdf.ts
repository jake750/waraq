// JPG/PNG images → one PDF, one image per page. (WEBP is turned into PNG by the caller with a canvas.)
import { concatTransformationMatrix, drawObject, PDFDocument, popGraphicsState, pushGraphicsState, type PDFImage, type PDFPage } from "pdf-lib";
import { jpegOrientation, orientMatrix, swapsSides } from "./exif";
import { PAPER_MM, type PageOpts } from "./fromHtml";
import { ConvertError } from "./errors";

export type ImageInput = { bytes: Uint8Array; fmt: "png" | "jpg" };
export type ImagesOpts = PageOpts & { fit: "page" | "image" };

const MM = 72 / 25.4;
const PX = 0.75; // 96 dpi pixels → points

/** Draws the image into the box as it is meant to be seen, turned by its EXIF orientation. */
function draw(page: PDFPage, img: PDFImage, o: number, x: number, y: number, w: number, h: number) {
  const name = page.node.newXObject("Image", img.ref);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...orientMatrix(o, x, y, w, h)), drawObject(name), popGraphicsState());
}

/**
 * Largest picture taken, in pixels (about 160 megapixels, well past a 600 dpi A2 scan). A PNG of a
 * few kilobytes can claim 50 000 × 50 000 pixels, and decoding it would take the app down.
 */
export const MAX_IMAGE_PIXELS = 160_000_000;

/** Width × height from a PNG's IHDR or a JPEG's frame header, read before decoding; null when unreadable. */
export function imagePixels(b: Uint8Array, fmt: "png" | "jpg"): number | null {
  const u16 = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const u32 = (i: number) => (u16(i) * 65536 + u16(i + 2));
  if (fmt === "png") return b.length >= 24 && b[12] === 0x49 && b[13] === 0x48 ? u32(16) * u32(20) : null;
  let p = 2;
  while (p + 9 <= b.length && b[p] === 0xff) {
    const m = b[p + 1]!;
    // SOF0–SOF15 carry the size (C4 = DHT, C8 = JPG, CC = DAC are not frames).
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return u16(p + 5) * u16(p + 7);
    if (m === 0xd9 || m === 0xda) return null;
    p += 2 + u16(p + 2);
  }
  return null;
}

export async function imagesToPdf(images: ImageInput[], opts: ImagesOpts, onImage?: (n: number) => void): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const [i, img] of images.entries()) {
    if ((imagePixels(img.bytes, img.fmt) ?? 0) > MAX_IMAGE_PIXELS) throw new ConvertError("too-large", `image ${i + 1}`);
    const embedded = img.fmt === "png" ? await pdf.embedPng(img.bytes) : await pdf.embedJpg(img.bytes);
    const o = img.fmt === "jpg" ? jpegOrientation(img.bytes) : 1;
    const [sw, sh] = swapsSides(o) ? [embedded.height, embedded.width] : [embedded.width, embedded.height];
    const iw = sw * PX;
    const ih = sh * PX;
    const m = opts.marginMm * MM;
    if (opts.fit === "image") {
      const page = pdf.addPage([iw + 2 * m, ih + 2 * m]);
      draw(page, embedded, o, m, m, iw, ih);
    } else {
      const [a, b] = PAPER_MM[opts.size].map((v) => v * MM);
      // The paper turns with each picture: a wide photo gets a landscape page instead of a strip.
      const [pw, ph] = opts.landscape || iw > ih * 1.05 ? [b, a] : [a, b];
      const page = pdf.addPage([pw, ph]);
      const k = Math.min((pw - 2 * m) / iw, (ph - 2 * m) / ih, 1 / PX); // never upscale past 72 dpi of the source
      const w = iw * k;
      const h = ih * k;
      draw(page, embedded, o, (pw - w) / 2, (ph - h) / 2, w, h);
    }
    onImage?.(i + 1);
  }
  return pdf.save({ useObjectStreams: true });
}
