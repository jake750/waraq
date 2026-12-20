// Compress: re-encode/downscale images and save with object streams.
// - JPEG (DCTDecode) images are re-encoded smaller and scaled down to the preset's size.
// - Images stored losslessly (FlateDecode, as screenshots and many scans are) become JPEG only when
//   that at least halves them: photos shrink a lot, while text and line art (which Flate already
//   stores well and JPEG would blur) are left as they are.
// - Streams stored more than once (the same picture or font on every page) are kept once.
// An image is replaced only if its new stream is smaller; the caller keeps the original
// file when the whole result isn't smaller (`smaller: false`), so a file never grows.

import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFContext, type PDFDocument, type PDFObject } from "pdf-lib";
import { loadPdf } from "./pages";

/**
 * JPEG → smaller JPEG (longest side ≤ maxDim), or null to leave it. Browser: a canvas. `size`: the
 * picture's size as the PDF states it, so it can be decoded straight to the size it is shrunk to.
 */
export type Reencode = (
  jpeg: Uint8Array,
  maxDim: number,
  quality: number,
  size?: { width: number; height: number },
) => Promise<{ bytes: Uint8Array; width: number; height: number } | null>;

/** `width`×`height` scaled down (never up) so its longer side is at most `maxDim`; at least 1×1. */
export function fitWithin(width: number, height: number, maxDim: number): { width: number; height: number; scaled: boolean } {
  const k = Math.min(1, maxDim / Math.max(width, height));
  const w = Math.max(1, Math.round(width * k));
  const h = Math.max(1, Math.round(height * k));
  return { width: w, height: h, scaled: w !== width || h !== height };
}
/** Raw 8-bit pixels (1 channel gray or 3 RGB, rows top to bottom) → JPEG, longest side ≤ maxDim. */
export type EncodePixels = (
  px: { data: Uint8Array; width: number; height: number; channels: 1 | 3 },
  maxDim: number,
  quality: number,
) => Promise<{ bytes: Uint8Array; width: number; height: number } | null>;
export type Codecs = { jpeg: Reencode; pixels?: EncodePixels };
/** `strip`: also drop what no reader shows (page thumbnails, editors' private data, XMP on pictures). */
export type CompressOpts = { maxDim: number; quality: number; strip?: boolean };
export type CompressResult = { bytes: Uint8Array; before: number; after: number; smaller: boolean };

const name = (d: PDFDict, key: string) => d.get(PDFName.of(key))?.toString();
/** A lossless image is turned into JPEG only when that leaves at most this share of it. */
const FLATE_GAIN = 0.5;
/** Lossless images smaller than this many pixels (icons, rules) are not worth touching. */
const FLATE_MIN_PIXELS = 40_000;

/** Gray (1) or RGB (3) components of an image's colour space; null for anything else (CMYK, indexed…). */
function components(d: PDFDict): 1 | 3 | null {
  const cs = name(d, "ColorSpace");
  if (cs === "/DeviceRGB") return 3;
  if (cs === "/DeviceGray") return 1;
  if (!cs?.startsWith("[")) return null;
  const arr = d.lookup(PDFName.of("ColorSpace"), PDFArray);
  const icc = arr.size() === 2 && arr.get(0).toString() === "/ICCBased" ? arr.lookup(1) : undefined;
  const n = icc instanceof PDFRawStream ? icc.dict.lookup(PDFName.of("N")) : undefined;
  return n instanceof PDFNumber && (n.asNumber() === 1 || n.asNumber() === 3) ? (n.asNumber() as 1 | 3) : null;
}

/** The only filter of a stream, whether written as a name or a one-item array. */
function onlyFilter(d: PDFDict): string | undefined {
  const f = d.lookup(PDFName.of("Filter"));
  if (f instanceof PDFName) return f.toString();
  if (f instanceof PDFArray && f.size() === 1) return f.lookup(0)?.toString();
  return undefined;
}

/**
 * Undoes PNG row predictors (Predictor ≥ 10 in DecodeParms): every row starts with its filter
 * type. `bpp` bytes per pixel, `row` bytes per row. Returns null when the data doesn't fit.
 */
export function unpredictPng(data: Uint8Array, row: number, bpp: number, rows: number): Uint8Array | null {
  if (data.length < (row + 1) * rows) return null;
  const out = new Uint8Array(row * rows);
  for (let y = 0; y < rows; y++) {
    const type = data[y * (row + 1)];
    const src = y * (row + 1) + 1;
    const at = y * row;
    for (let x = 0; x < row; x++) {
      const raw = data[src + x];
      const a = x >= bpp ? out[at + x - bpp] : 0;
      const b = y > 0 ? out[at - row + x] : 0;
      const c = x >= bpp && y > 0 ? out[at - row + x - bpp] : 0;
      let v: number;
      if (type === 0) v = raw;
      else if (type === 1) v = raw + a;
      else if (type === 2) v = raw + b;
      else if (type === 3) v = raw + ((a + b) >> 1);
      else if (type === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else return null;
      out[at + x] = v & 0xff;
    }
  }
  return out;
}

/** A lossless (Flate) image's raw 8-bit pixels, or null when it isn't one we can read exactly. */
export function flatePixels(s: PDFRawStream): { data: Uint8Array; width: number; height: number; channels: 1 | 3 } | null {
  const d = s.dict;
  if (onlyFilter(d) !== "/FlateDecode") return null;
  // Masks, decode arrays and colour-key masks change what the pixels mean: leave those images alone.
  if (d.get(PDFName.of("ImageMask"))?.toString() === "true" || d.get(PDFName.of("Decode")) || d.get(PDFName.of("Mask")) instanceof PDFArray) return null;
  const bpc = d.lookup(PDFName.of("BitsPerComponent"));
  const w = d.lookup(PDFName.of("Width"));
  const h = d.lookup(PDFName.of("Height"));
  const channels = components(d);
  if (!(bpc instanceof PDFNumber) || bpc.asNumber() !== 8 || !(w instanceof PDFNumber) || !(h instanceof PDFNumber) || !channels) return null;
  const width = w.asNumber();
  const height = h.asNumber();
  let data: Uint8Array;
  try {
    data = decodePDFRawStream(s).decode();
  } catch {
    return null;
  }
  const parms = d.lookup(PDFName.of("DecodeParms"));
  const predictor = parms instanceof PDFDict ? parms.lookup(PDFName.of("Predictor")) : undefined;
  const pred = predictor instanceof PDFNumber ? predictor.asNumber() : 1;
  if (pred >= 10) {
    const colors = parms instanceof PDFDict ? parms.lookup(PDFName.of("Colors")) : undefined;
    if (colors instanceof PDFNumber && colors.asNumber() !== channels) return null;
    const un = unpredictPng(data, width * channels, channels, height);
    if (!un) return null;
    data = un;
  } else if (pred !== 1) return null; // TIFF predictor: rare in images, not handled
  if (data.length < width * height * channels) return null;
  return { data: data.subarray(0, width * height * channels), width, height, channels };
}

const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/**
 * Gray (1) or RGB (3) pixels as canvas RGBA, opaque. A whole pixel is written at once (one 32-bit
 * word, no branch per channel): a scanned page has tens of millions of channels to copy.
 */
export function toRgba(data: Uint8Array, width: number, height: number, channels: 1 | 3): Uint8ClampedArray<ArrayBuffer> {
  const n = width * height;
  const rgba = new Uint8ClampedArray(n * 4);
  if (!littleEndian) {
    for (let i = 0, j = 0; i < n; i++, j += channels) {
      rgba[i * 4] = data[j];
      rgba[i * 4 + 1] = data[channels === 3 ? j + 1 : j];
      rgba[i * 4 + 2] = data[channels === 3 ? j + 2 : j];
      rgba[i * 4 + 3] = 255;
    }
    return rgba;
  }
  const words = new Uint32Array(rgba.buffer);
  if (channels === 1)
    for (let i = 0; i < n; i++) {
      const v = data[i];
      words[i] = 0xff000000 | (v << 16) | (v << 8) | v;
    }
  else for (let i = 0, j = 0; i < n; i++, j += 3) words[i] = 0xff000000 | (data[j + 2] << 16) | (data[j + 1] << 8) | data[j];
  return rgba;
}

/** A quick fingerprint of bytes (FNV-1a), to find streams that may be the same. */
function fingerprint(b: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return h >>> 0;
}
/** Byte-for-byte equal. A plain loop: `every` called a function per byte, slow on big pictures and fonts. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** References inside `o` (not following them) changed by `swap`. */
function rewire(o: PDFObject, swap: (r: PDFRef) => PDFRef | undefined) {
  if (o instanceof PDFRawStream) return rewire(o.dict, swap);
  if (o instanceof PDFDict) {
    for (const [k, v] of o.entries()) {
      if (v instanceof PDFRef) {
        const to = swap(v);
        if (to) o.set(k, to);
      } else rewire(v, swap);
    }
  } else if (o instanceof PDFArray) {
    o.asArray().forEach((v, i) => {
      if (v instanceof PDFRef) {
        const to = swap(v);
        if (to) o.set(i, to);
      } else rewire(v, swap);
    });
  }
}

/** Streams stored more than once (same dictionary and bytes) kept once. Returns how many went. */
export function dedupeStreams(ctx: PDFContext): number {
  const byKey = new Map<string, { ref: PDFRef; s: PDFRawStream }[]>();
  const alias = new Map<string, PDFRef>();
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const key = `${obj.dict.toString()}|${obj.contents.length}|${fingerprint(obj.contents)}`;
    let list = byKey.get(key);
    if (!list) byKey.set(key, (list = []));
    const twin = list.find((x) => sameBytes(x.s.contents, obj.contents));
    if (twin) alias.set(ref.toString(), twin.ref);
    else list.push({ ref, s: obj });
  }
  if (!alias.size) return 0;
  const swap = (r: PDFRef) => alias.get(r.toString());
  for (const [, obj] of ctx.enumerateIndirectObjects()) rewire(obj, swap);
  for (const key of alias.keys()) {
    const [num, gen] = key.split(" ").map(Number);
    ctx.delete(PDFRef.of(num, gen));
  }
  return alias.size;
}

/**
 * The longest side, in pixels, a picture needs to print at `dpi` on the largest page of the file
 * (a picture never needs more than the page it fills). Slides get less, posters more; kept in
 * 600–5000 so an odd page box can't ask for nothing or for everything.
 */
export function maxDimFor(pageSizes: { width: number; height: number }[], dpi: number): number {
  const longest = Math.max(0, ...pageSizes.map((s) => Math.max(Math.abs(s.width), Math.abs(s.height))));
  if (!longest) return Math.round(11.69 * dpi); // A4 when the file says nothing usable
  return Math.min(5000, Math.max(600, Math.round((longest / 72) * dpi)));
}

/** Drops what no reader shows: page thumbnails, editors' private data, XMP packets on pages and pictures. */
export function stripExtras(pdf: PDFDocument): void {
  const drop = (d: PDFDict, ...keys: string[]) => keys.forEach((k) => d.delete(PDFName.of(k)));
  drop(pdf.catalog, "PieceInfo", "SpiderInfo");
  for (const page of pdf.getPages()) drop(page.node, "Thumb", "PieceInfo", "Metadata");
  for (const [, obj] of pdf.context.enumerateIndirectObjects())
    if (obj instanceof PDFRawStream && name(obj.dict, "Subtype") === "/Image") drop(obj.dict, "Metadata", "PieceInfo");
}

/** Removes objects nothing in the document points to (left behind by edits or by `stripExtras`). Returns how many. */
export function dropUnreachable(ctx: PDFContext): number {
  const seen = new Set<string>();
  const stack: PDFObject[] = [];
  const t = ctx.trailerInfo;
  for (const r of [t.Root, t.Info, t.Encrypt]) if (r) stack.push(r);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) {
      const k = o.toString();
      if (seen.has(k)) continue;
      seen.add(k);
      const v = ctx.lookup(o);
      if (v) stack.push(v);
    } else if (o instanceof PDFStream) stack.push(o.dict);
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) stack.push(v);
    else if (o instanceof PDFArray) for (const v of o.asArray()) stack.push(v);
  }
  let n = 0;
  for (const [ref] of [...ctx.enumerateIndirectObjects()])
    if (!seen.has(ref.toString())) {
      ctx.delete(ref);
      n++;
    }
  return n;
}

export type SizeAudit = { images: number; fonts: number; other: number; total: number };

/** Where a file's bytes are: pictures, embedded fonts, and everything else (text, drawings, structure). */
export function sizeAudit(pdf: PDFDocument, total: number): SizeAudit {
  const fontFiles = new Set<string>();
  let images = 0;
  let fonts = 0;
  const streams: [PDFRef, PDFRawStream][] = [];
  for (const [ref, obj] of pdf.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) streams.push([ref, obj]);
    else if (obj instanceof PDFDict && name(obj, "Type") === "/FontDescriptor")
      for (const k of ["FontFile", "FontFile2", "FontFile3"]) {
        const r = obj.get(PDFName.of(k));
        if (r instanceof PDFRef) fontFiles.add(r.toString());
      }
  }
  for (const [ref, s] of streams) {
    if (name(s.dict, "Subtype") === "/Image") images += s.contents.length;
    else if (fontFiles.has(ref.toString())) fonts += s.contents.length;
  }
  const sum = Math.max(total, images + fonts);
  return { images, fonts, other: Math.max(0, sum - images - fonts), total: sum };
}

export async function compressPdf(input: Uint8Array, opts: CompressOpts, codecs: Codecs, onImage?: (n: number) => void): Promise<CompressResult> {
  const pdf = await loadPdf(input);
  const ctx = pdf.context;
  let n = 0;
  const swapIn = (ref: PDFRef, d: PDFDict, out: { bytes: Uint8Array; width: number; height: number }) => {
    const nd = d.clone(ctx);
    nd.set(PDFName.of("Filter"), PDFName.of("DCTDecode"));
    nd.delete(PDFName.of("DecodeParms"));
    nd.set(PDFName.of("Width"), PDFNumber.of(out.width));
    nd.set(PDFName.of("Height"), PDFNumber.of(out.height));
    nd.set(PDFName.of("ColorSpace"), PDFName.of("DeviceRGB"));
    nd.set(PDFName.of("BitsPerComponent"), PDFNumber.of(8));
    nd.set(PDFName.of("Length"), PDFNumber.of(out.bytes.length));
    ctx.assign(ref, PDFRawStream.of(nd, out.bytes));
  };
  for (const [ref, obj] of [...ctx.enumerateIndirectObjects()]) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (name(d, "Subtype") !== "/Image") continue;
    const filter = onlyFilter(d);
    if (filter === "/DCTDecode") {
      // Canvas output is 8-bit RGB: leave CMYK/indexed/decoded images alone.
      if (d.get(PDFName.of("Decode")) || !components(d)) continue;
      const w = d.lookup(PDFName.of("Width"));
      const h = d.lookup(PDFName.of("Height"));
      const size = w instanceof PDFNumber && h instanceof PDFNumber ? { width: w.asNumber(), height: h.asNumber() } : undefined;
      const out = await codecs.jpeg(obj.contents, opts.maxDim, opts.quality, size).catch(() => null);
      onImage?.(++n);
      if (out && out.bytes.length < obj.contents.length) swapIn(ref, d, out);
    } else if (filter === "/FlateDecode" && codecs.pixels) {
      const w = d.lookup(PDFName.of("Width"));
      const h = d.lookup(PDFName.of("Height"));
      if (!(w instanceof PDFNumber) || !(h instanceof PDFNumber) || w.asNumber() * h.asNumber() < FLATE_MIN_PIXELS) continue;
      const px = flatePixels(obj);
      if (!px) continue;
      const out = await codecs.pixels(px, opts.maxDim, opts.quality).catch(() => null);
      onImage?.(++n);
      if (out && out.bytes.length <= obj.contents.length * FLATE_GAIN) swapIn(ref, d, out);
    }
  }
  dedupeStreams(ctx);
  if (opts.strip) stripExtras(pdf);
  dropUnreachable(ctx);
  const bytes = await pdf.save({ useObjectStreams: true });
  return { bytes, before: input.length, after: bytes.length, smaller: bytes.length < input.length };
}
