import { inflateSync } from "node:zlib";
import { encodeTiff, tiffWriter } from "../../src/convert/tiff";

/** Reads back the tags of each page (IFD) of a little-endian TIFF. */
function readTiff(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const pages: Record<number, number>[] = [];
  let at = v.getUint32(4, true);
  while (at) {
    const n = v.getUint16(at, true);
    const tags: Record<number, number> = {};
    for (let i = 0; i < n; i++) {
      const o = at + 2 + i * 12;
      const type = v.getUint16(o + 2, true);
      tags[v.getUint16(o, true)] = type === 3 && v.getUint32(o + 4, true) === 1 ? v.getUint16(o + 8, true) : v.getUint32(o + 8, true);
    }
    pages.push(tags);
    at = v.getUint32(at + 2 + n * 12, true);
  }
  return pages;
}

const page = (w: number, h: number, r: number) => {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set([r, 20, 30, 255], i * 4);
  return { rgba, w, h, dpi: 150 };
};

test("two pages, deflated RGB with their size and resolution", async () => {
  const b = await encodeTiff([page(4, 3, 200), page(2, 2, 10)]);
  expect([...b.slice(0, 4)]).toEqual([0x49, 0x49, 42, 0]);
  const [p1, p2] = readTiff(b);
  expect(p1[256]).toBe(4);
  expect(p1[257]).toBe(3);
  expect(p1[259]).toBe(8);
  expect(p2[256]).toBe(2);
  const strip = b.slice(p1[273], p1[273] + p1[279]);
  const px = inflateSync(strip);
  expect([...px.slice(0, 3)]).toEqual([200, 20, 30]);
  expect(px.length).toBe(4 * 3 * 3);
  const res = new DataView(b.buffer).getUint32(p1[282], true);
  expect(res).toBe(150);
});

test("without compression the samples are stored as they are", async () => {
  const b = await encodeTiff([page(2, 1, 99)], false);
  const [p] = readTiff(b);
  expect(p[259]).toBe(1);
  expect([...b.slice(p[273], p[273] + 6)]).toEqual([99, 20, 30, 99, 20, 30]);
});

test("written a page at a time, the file is the same as from all pages at once", async () => {
  const w = tiffWriter(false);
  await w.add(page(4, 3, 200));
  await w.add(page(2, 2, 10));
  expect([...w.finish()]).toEqual([...(await encodeTiff([page(4, 3, 200), page(2, 2, 10)], false))]);
});

test("see-through pixels are laid on white; opaque ones are kept", async () => {
  const rgba = new Uint8ClampedArray([10, 20, 30, 255, 0, 0, 0, 0, 100, 100, 100, 128]);
  const b = await encodeTiff([{ rgba, w: 3, h: 1, dpi: 72 }], false);
  const [p] = readTiff(b);
  expect([...b.slice(p[273], p[273] + 9)]).toEqual([10, 20, 30, 255, 255, 255, 177, 177, 177]);
});
