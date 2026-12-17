// A multi-page TIFF (one image per PDF page), RGB, Deflate-compressed when the platform can
// (CompressionStream), with the resolution stored so printers and archives size it right.

export type TiffPage = { rgba: Uint8ClampedArray; w: number; h: number; dpi: number };

/** zlib-wrapped Deflate (TIFF compression 8), or null when the platform has no CompressionStream. */
async function deflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** RGB samples of an RGBA picture, laid on white where it is see-through (opaque pixels copied as they are). */
function rgbOf(p: TiffPage): Uint8Array {
  const out = new Uint8Array(p.w * p.h * 3);
  const px = p.rgba;
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) {
    const alpha = px[i + 3];
    if (alpha === 255) {
      out[j] = px[i];
      out[j + 1] = px[i + 1];
      out[j + 2] = px[i + 2];
      continue;
    }
    const a = alpha / 255;
    out[j] = Math.round(px[i] * a + 255 * (1 - a));
    out[j + 1] = Math.round(px[i + 1] * a + 255 * (1 - a));
    out[j + 2] = Math.round(px[i + 2] * a + 255 * (1 - a));
  }
  return out;
}

/** The TIFF file of `pages`, in order. */
export async function encodeTiff(pages: TiffPage[], compress = true): Promise<Uint8Array> {
  const w = tiffWriter(compress);
  for (const p of pages) await w.add(p);
  return w.finish();
}

/**
 * A TIFF written a page at a time: each page is turned into its (compressed) strip as it is added
 * and its pixels can go. Gathering every page's RGBA first held the whole document as raw pixels
 * (about 15 MB a page at 200 dpi: 1.5 GB for 100 pages) before anything was written.
 */
export function tiffWriter(compress = true): { add(p: TiffPage): Promise<void>; finish(): Uint8Array } {
  const parts: Uint8Array[] = [];
  let size = 8;
  const push = (b: Uint8Array) => {
    parts.push(b);
    const at = size;
    size += b.length;
    if (size % 2) {
      parts.push(new Uint8Array(1)); // TIFF offsets are word-aligned
      size++;
    }
    return at;
  };
  const header = new Uint8Array(8);
  const hv = new DataView(header.buffer);
  header.set([0x49, 0x49]); // "II": little-endian
  hv.setUint16(2, 42, true);
  const ifdLinks: { buf: DataView; at: number }[] = [{ buf: hv, at: 4 }];
  const add = async (p: TiffPage) => {
    const raw = rgbOf(p);
    const packed = compress ? await deflate(raw) : null;
    const strip = push(packed ?? raw);
    const extra = new Uint8Array(6 + 16);
    const ev = new DataView(extra.buffer);
    [8, 8, 8].forEach((v, i) => ev.setUint16(i * 2, v, true));
    ev.setUint32(6, Math.round(p.dpi), true);
    ev.setUint32(10, 1, true);
    ev.setUint32(14, Math.round(p.dpi), true);
    ev.setUint32(18, 1, true);
    const extraAt = push(extra);
    // [tag, type (3 SHORT, 4 LONG, 5 RATIONAL), count, value or offset]
    const entries: [number, number, number, number][] = [
      [256, 4, 1, p.w],
      [257, 4, 1, p.h],
      [258, 3, 3, extraAt],
      [259, 3, 1, packed ? 8 : 1],
      [262, 3, 1, 2],
      [273, 4, 1, strip],
      [277, 3, 1, 3],
      [278, 4, 1, p.h],
      [279, 4, 1, (packed ?? raw).length],
      [282, 5, 1, extraAt + 6],
      [283, 5, 1, extraAt + 14],
      [284, 3, 1, 1],
      [296, 3, 1, 2],
    ];
    const ifd = new Uint8Array(2 + entries.length * 12 + 4);
    const v = new DataView(ifd.buffer);
    v.setUint16(0, entries.length, true);
    entries.forEach(([tag, type, count, value], i) => {
      const o = 2 + i * 12;
      v.setUint16(o, tag, true);
      v.setUint16(o + 2, type, true);
      v.setUint32(o + 4, count, true);
      if (type === 3 && count === 1) v.setUint16(o + 8, value, true);
      else v.setUint32(o + 8, value, true);
    });
    const ifdAt = push(ifd);
    const link = ifdLinks[ifdLinks.length - 1];
    link.buf.setUint32(link.at, ifdAt, true);
    ifdLinks.push({ buf: v, at: 2 + entries.length * 12 });
  };
  const finish = () => {
    const out = new Uint8Array(size);
    out.set(header, 0);
    let at = 8;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  return { add, finish };
}
