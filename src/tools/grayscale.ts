// Grayscale: a copy of the PDF in shades of grey, with its text still text. The colour operators
// of every page and form (rg, RG, k, K, and sc/scn in RGB or CMYK spaces) are rewritten as grey,
// and the pictures are turned grey: 8-bit RGB Flate pictures here, JPEGs through an injected
// re-encoder. Shadings, patterns and other picture kinds keep their colour.

import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, type PDFContext, type PDFDocument } from "pdf-lib";
import { decodePDFRawStream } from "pdf-lib";
import { fromBytes, toBytes, tokens } from "../editor/unprint";
import { channelsOf, samples } from "./images";
import { loadPdf } from "./pages";

/** JPEG → the same picture in grey (still a JPEG), or null to leave it. Browser: a canvas. */
export type GrayJpeg = (jpeg: Uint8Array) => Promise<Uint8Array | null>;

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
export const rgbGray = (r: number, g: number, b: number) => Math.min(1, Math.max(0, 0.299 * r + 0.587 * g + 0.114 * b));
export const cmykGray = (c: number, m: number, y: number, k: number) => Math.min(1, Math.max(0, 1 - Math.min(1, 0.3 * c + 0.59 * m + 0.11 * y + k)));

/** Components of a colour space name in a resource dictionary: 3 RGB, 4 CMYK, 0 anything else. */
export type SpaceOf = (name: string) => number;

/**
 * A content stream with its colours turned grey (a byte string in, a byte string out).
 * `spaceOf` tells how many components a named colour space (from the resources) has.
 */
export function grayContent(src: string, spaceOf: SpaceOf): string {
  let out = "";
  let last = 0;
  // Components of the current fill and stroke spaces when they were made grey (else 0).
  let fill = 0;
  let stroke = 0;
  const stack: { s: number; v?: number; name?: string }[] = [];
  const put = (s: number, e: number, text: string) => {
    out += src.slice(last, s) + text;
    last = e;
  };
  for (const t of tokens(src)) {
    if (t.t !== "op") {
      stack.push({ s: t.s, v: t.t === "num" ? t.v : undefined, name: t.t === "name" ? t.v : undefined });
      continue;
    }
    const nums = stack.filter((x) => x.v !== undefined).map((x) => x.v!);
    const from = stack.length ? stack[0].s : t.s;
    const all = stack.length === nums.length;
    switch (t.v) {
      case "rg":
      case "RG":
        if (all && nums.length === 3) put(from, t.e, `${f(rgbGray(nums[0], nums[1], nums[2]))} ${t.v === "rg" ? "g" : "G"}`);
        break;
      case "k":
      case "K":
        if (all && nums.length === 4) put(from, t.e, `${f(cmykGray(nums[0], nums[1], nums[2], nums[3]))} ${t.v === "k" ? "g" : "G"}`);
        break;
      case "cs":
      case "CS": {
        const n = stack.length === 1 && stack[0].name ? stack[0].name : "";
        const comps = n === "DeviceRGB" || n === "CalRGB" ? 3 : n === "DeviceCMYK" ? 4 : n.startsWith("Device") || n === "Pattern" ? 0 : spaceOf(n);
        if (comps) put(from, t.e, `/DeviceGray ${t.v}`);
        if (t.v === "cs") fill = comps;
        else stroke = comps;
        break;
      }
      case "sc":
      case "scn":
      case "SC":
      case "SCN": {
        const comps = t.v === "sc" || t.v === "scn" ? fill : stroke;
        if (comps && all && nums.length === comps)
          put(from, t.e, `${f(comps === 3 ? rgbGray(nums[0], nums[1], nums[2]) : cmykGray(nums[0], nums[1], nums[2], nums[3]))} ${t.v}`);
        break;
      }
    }
    stack.length = 0;
  }
  return out + src.slice(last);
}

/** A colour space name's components, looked up in a resources dictionary. */
function spacesIn(res: PDFDict | undefined): SpaceOf {
  const dict = res?.lookup(PDFName.of("ColorSpace"));
  return (name) => {
    if (!(dict instanceof PDFDict)) return 0;
    const cs = dict.lookup(PDFName.of(name));
    if (cs instanceof PDFName) return { DeviceRGB: 3, CalRGB: 3, DeviceCMYK: 4 }[cs.decodeText()] ?? 0;
    if (!(cs instanceof PDFArray) || !cs.size()) return 0;
    const kind = String(cs.lookup(0));
    if (kind === "/CalRGB") return 3;
    if (kind === "/ICCBased") {
      const icc = cs.lookup(1);
      const n = icc instanceof PDFRawStream ? icc.dict.lookup(PDFName.of("N")) : undefined;
      return n instanceof PDFNumber && (n.asNumber() === 3 || n.asNumber() === 4) ? n.asNumber() : 0;
    }
    return 0;
  };
}

/** A stream with new (decoded) contents, keeping its other entries. */
function restream(ctx: PDFContext, s: PDFRawStream, bytes: Uint8Array, set: Record<string, PDFName | PDFNumber> = {}): PDFRawStream {
  const out = ctx.flateStream(bytes);
  for (const [k, v] of s.dict.entries()) if (!["Filter", "DecodeParms", "Length"].includes(k.decodeText())) out.dict.set(k, v);
  for (const [k, v] of Object.entries(set)) out.dict.set(PDFName.of(k), v);
  return out;
}

export type GrayResult = { bytes: Uint8Array; pictures: number; kept: number };

export async function grayscalePdf(input: Uint8Array, grayJpeg: GrayJpeg): Promise<GrayResult> {
  const pdf: PDFDocument = await loadPdf(input);
  const ctx = pdf.context;
  let pictures = 0;
  let kept = 0;
  const decoded = (s: PDFRawStream) => (s.dict.get(PDFName.of("Filter")) ? decodePDFRawStream(s).decode() : s.contents);

  for (const page of pdf.getPages()) {
    const raw = page.node.get(PDFName.of("Contents"));
    if (!raw) continue;
    const contents = ctx.lookup(raw);
    const parts = contents instanceof PDFArray ? contents.asArray().map((r) => ctx.lookup(r)) : [contents];
    if (!parts.every((p) => p instanceof PDFRawStream)) continue;
    let src: string;
    try {
      src = parts.map((p) => fromBytes(decoded(p as PDFRawStream))).join("\n");
    } catch {
      continue;
    }
    page.node.set(PDFName.of("Contents"), ctx.register(ctx.flateStream(toBytes(grayContent(src, spacesIn(page.node.Resources()))))));
  }

  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    const sub = String(d.get(PDFName.of("Subtype")));
    if (sub === "/Form") {
      try {
        const res = d.lookup(PDFName.of("Resources"));
        ctx.assign(ref, restream(ctx, obj, toBytes(grayContent(fromBytes(decoded(obj)), spacesIn(res instanceof PDFDict ? res : undefined)))));
      } catch {
        /* a form we can't read keeps its colours */
      }
      continue;
    }
    if (sub !== "/Image" || String(d.get(PDFName.of("ImageMask"))) === "true") continue;
    const filter = String(d.get(PDFName.of("Filter")));
    const w = (d.lookup(PDFName.of("Width")) as PDFNumber | undefined)?.asNumber?.() ?? 0;
    const h = (d.lookup(PDFName.of("Height")) as PDFNumber | undefined)?.asNumber?.() ?? 0;
    const ch = channelsOf(pdf, d);
    if (ch === 1) continue; // already grey
    if (filter === "/DCTDecode") {
      const cs = d.get(PDFName.of("ColorSpace"));
      if (d.get(PDFName.of("Decode")) || String(cs) === "/DeviceCMYK") {
        kept++;
        continue;
      }
      const out = await grayJpeg(obj.contents).catch(() => null);
      if (!out) {
        kept++;
        continue;
      }
      // The new JPEG has three equal channels, so its colour space stays as it was.
      const nd = d.clone(ctx);
      nd.set(PDFName.of("Length"), PDFNumber.of(out.length));
      ctx.assign(ref, PDFRawStream.of(nd, out));
      pictures++;
      continue;
    }
    const bpc = (d.lookup(PDFName.of("BitsPerComponent")) as PDFNumber | undefined)?.asNumber?.() ?? 8;
    const data = ch === 3 && bpc === 8 && !d.get(PDFName.of("Decode")) ? samples(obj, w, 3) : null;
    if (!data || data.length < w * h * 3) {
      kept++;
      continue;
    }
    const gray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) gray[i] = Math.round(rgbGray(data[i * 3] / 255, data[i * 3 + 1] / 255, data[i * 3 + 2] / 255) * 255);
    ctx.assign(ref, restream(ctx, obj, gray, { ColorSpace: PDFName.of("DeviceGray"), BitsPerComponent: PDFNumber.of(8) }));
    pictures++;
  }
  return { bytes: await pdf.save({ useObjectStreams: true }), pictures, kept };
}

/** A JPEG in grey through the browser's canvas. */
export const canvasGrayJpeg: GrayJpeg = async (jpeg) => {
  const bmp = await createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d")!;
  g.filter = "grayscale(1)";
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  // Its bitmap goes now, not whenever the collector gets to it: a file of big scans made one per picture.
  c.width = c.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
};
