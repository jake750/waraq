// Pictures inside a PDF, taken out as files. JPEG photos are saved exactly as stored (no
// re-encoding); 8-bit RGB and grey pictures (with their transparency) become PNGs through an
// injected encoder. Other kinds (CMYK, indexed colours, JPEG 2000, fax) are counted as skipped.

import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream, type PDFDocument } from "pdf-lib";
import { loadPdf } from "./pages";

/** `page`: the first page (1-based) the picture is on. */
export type Extracted = { bytes: Uint8Array; ext: "jpg" | "png"; w: number; h: number; page: number };
export type ToPng = (rgba: Uint8ClampedArray, w: number, h: number) => Promise<Uint8Array>;

const name = (d: PDFDict, k: string) => {
  const v = d.lookup(PDFName.of(k));
  return v instanceof PDFName ? v.decodeText() : v instanceof PDFArray && v.size() ? String(v.lookup(0)).replace(/^\//, "") : "";
};
const num = (d: PDFDict, k: string) => {
  const v = d.lookup(PDFName.of(k));
  return v instanceof PDFNumber ? v.asNumber() : undefined;
};
const filters = (d: PDFDict) => {
  const f = d.lookup(PDFName.of("Filter"));
  return f instanceof PDFName ? [f.decodeText()] : f instanceof PDFArray ? f.asArray().map((x) => String(x).replace(/^\//, "")) : [];
};

/** Undoes PNG row filters (Predictor 10–15): `bpp` bytes a pixel, `cols` pixels a row. */
export function unpredict(data: Uint8Array, cols: number, bpp: number): Uint8Array {
  const row = cols * bpp;
  const rows = Math.floor(data.length / (row + 1));
  const out = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) {
    const type = data[y * (row + 1)];
    const src = y * (row + 1) + 1;
    const at = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= bpp ? out[at + x - bpp] : 0;
      const b = y ? out[at - row + x] : 0;
      const c = y && x >= bpp ? out[at - row + x - bpp] : 0;
      const v = data[src + x];
      let p = 0;
      if (type === 1) p = a;
      else if (type === 2) p = b;
      else if (type === 3) p = (a + b) >> 1;
      else if (type === 4) {
        const q = a + b - c;
        const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - b), Math.abs(q - c)];
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[at + x] = (v + p) & 255;
    }
  }
  return out;
}

/** The decoded samples of an 8-bit Flate (or unfiltered) picture, or null for a kind not handled. */
export function samples(s: PDFRawStream, w: number, channels: number): Uint8Array | null {
  const f = filters(s.dict);
  if (f.some((x) => x !== "FlateDecode")) return null;
  const raw = f.length ? decodePDFRawStream(s).decode() : s.contents;
  const parms = s.dict.lookup(PDFName.of("DecodeParms"));
  const pred = parms instanceof PDFDict ? (num(parms, "Predictor") ?? 1) : 1;
  if (pred >= 10) return unpredict(raw, w, channels);
  return pred === 1 ? raw : null;
}

/** How many colour channels a colour space has (1 grey, 3 RGB), or 0 when not handled. */
export function channelsOf(doc: PDFDocument, d: PDFDict): number {
  const cs = d.lookup(PDFName.of("ColorSpace"));
  if (cs instanceof PDFName) return { DeviceRGB: 3, DeviceGray: 1, CalRGB: 3, CalGray: 1 }[cs.decodeText()] ?? 0;
  if (cs instanceof PDFArray && String(cs.lookup(0)) === "/ICCBased") {
    const icc = cs.lookup(1);
    const n = icc instanceof PDFRawStream ? num(icc.dict, "N") : undefined;
    return n === 3 || n === 1 ? n : 0;
  }
  void doc;
  return 0;
}

/** Every picture in the document (each once, however often it is shown), and how many were skipped. */
/** `pages`: only pictures on these pages (0-based). `repeats`: copies of a picture already taken. */
export async function extractImages(
  bytes: Uint8Array,
  toPng: ToPng,
  minSide = 16,
  opts: { pages?: number[] } = {},
): Promise<{ images: Extracted[]; skipped: number; repeats: number }> {
  const doc = await loadPdf(bytes);
  const seen = new Set<string>();
  const images: Extracted[] = [];
  let skipped = 0;
  // The same picture stored more than once (a logo copied onto every page) is taken once.
  const kept = new Map<string, Uint8Array[]>();
  let repeats = 0;
  const twice = (s: PDFRawStream, w: number, h: number) => {
    const key = `${w}x${h}:${s.contents.length}:${s.contents[0]}:${s.contents[s.contents.length >> 1]}:${s.contents[s.contents.length - 1]}`;
    const list = kept.get(key) ?? [];
    if (list.some((b) => b.length === s.contents.length && b.every((v, i) => v === s.contents[i]))) return true;
    list.push(s.contents);
    kept.set(key, list);
    return false;
  };
  let page = 0;
  const visit = async (res: unknown) => {
    if (!(res instanceof PDFDict)) return;
    const xo = res.lookup(PDFName.of("XObject"));
    if (!(xo instanceof PDFDict)) return;
    for (const [, v] of xo.entries()) {
      const key = v instanceof PDFRef ? v.toString() : "";
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      const s = doc.context.lookup(v);
      if (!(s instanceof PDFRawStream)) continue;
      const sub = name(s.dict, "Subtype");
      if (sub === "Form") {
        await visit(s.dict.lookup(PDFName.of("Resources")));
        continue;
      }
      if (sub !== "Image") continue;
      const [w, h] = [num(s.dict, "Width") ?? 0, num(s.dict, "Height") ?? 0];
      if (w < minSide || h < minSide || s.dict.lookup(PDFName.of("ImageMask"))?.toString() === "true") continue;
      if (twice(s, w, h)) {
        repeats++;
        continue;
      }
      const f = filters(s.dict);
      if (f.length === 1 && f[0] === "DCTDecode") {
        images.push({ bytes: s.contents, ext: "jpg", w, h, page });
        continue;
      }
      const ch = channelsOf(doc, s.dict);
      const data = ch && (num(s.dict, "BitsPerComponent") ?? 8) === 8 ? samples(s, w, ch) : null;
      if (!data || data.length < w * h * ch) {
        skipped++;
        continue;
      }
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const o = i * 4;
        if (ch === 3) [rgba[o], rgba[o + 1], rgba[o + 2]] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
        else rgba[o] = rgba[o + 1] = rgba[o + 2] = data[i];
        rgba[o + 3] = 255;
      }
      // Its transparency, when it has one of the same size.
      const sm = s.dict.lookup(PDFName.of("SMask"));
      if (sm instanceof PDFRawStream && num(sm.dict, "Width") === w && num(sm.dict, "Height") === h) {
        const a = samples(sm, w, 1);
        if (a) for (let i = 0; i < w * h; i++) rgba[i * 4 + 3] = a[i];
      }
      images.push({ bytes: await toPng(rgba, w, h), ext: "png", w, h, page });
    }
  };
  const only = opts.pages && new Set(opts.pages);
  for (const [i, p] of doc.getPages().entries()) {
    if (only && !only.has(i)) continue;
    page = i + 1;
    await visit(p.node.Resources());
  }
  return { images, skipped, repeats };
}

/** A picture's PNG through the browser's canvas. */
export const canvasPng: ToPng = async (rgba, w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
};
