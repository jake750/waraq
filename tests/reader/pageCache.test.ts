import { PageCache, pageKey } from "../../src/reader/pageCache";

const canvas = (w: number, h: number) => ({ width: w, height: h });
const entry = (w: number, h: number) => ({ canvas: canvas(w, h), ratio: 1, light: true, tone: "d" });

test("a page put back is taken out whole, once", () => {
  const cache = new PageCache(1000);
  const e = entry(10, 10);
  cache.put("a", e);
  expect(cache.take("a")).toBe(e);
  expect(cache.take("a")).toBeUndefined();
  expect(cache.used).toBe(0);
  expect(e.canvas.width).toBe(10); // taken back, not freed
});

test("past the budget the oldest pages are freed first", () => {
  const cache = new PageCache(250);
  const a = entry(10, 10);
  const b = entry(10, 10);
  const c = entry(10, 10);
  cache.put("a", a);
  cache.put("b", b);
  cache.put("c", c);
  expect(cache.size).toBe(2);
  expect(a.canvas.width).toBe(0);
  expect(cache.take("a")).toBeUndefined();
  expect(cache.take("c")).toBe(c);
});

test("a page bigger than the whole budget is freed, not kept; clear frees the rest", () => {
  const cache = new PageCache(50);
  const big = entry(10, 10);
  cache.put("big", big);
  expect(cache.size).toBe(0);
  expect(big.canvas.width).toBe(0);
  const small = entry(5, 5);
  cache.put("s", small);
  cache.clear();
  expect(small.canvas.width).toBe(0);
  expect(cache.used).toBe(0);
});

test("the key changes with anything that changes the picture", () => {
  const k = pageKey("doc", 3, 1.5, 2, "d", 0, 0);
  expect(pageKey("doc", 3, 1.5, 2, "d", 0, 0)).toBe(k);
  expect(new Set([pageKey("doc", 4, 1.5, 2, "d", 0, 0), pageKey("doc", 3, 1.6, 2, "d", 0, 0), pageKey("doc", 3, 1.5, 2, "n1", 0, 0), pageKey("doc", 3, 1.5, 2, "d", 90, 0), pageKey("doc", 3, 1.5, 2, "d", 0, 1)]).has(k)).toBe(false);
});

test("a thumbnail's cache key changes with everything that changes its picture", async () => {
  const { thumbKey } = await import("../../src/pdf/PdfThumb");
  const base = thumbKey("fp", 3, 132, 0, false, false);
  expect(thumbKey("fp", 3, 132, 0, false, false)).toBe(base);
  for (const other of [
    thumbKey("fp2", 3, 132, 0, false, false),
    thumbKey("fp", 4, 132, 0, false, false),
    thumbKey("fp", 3, 168, 0, false, false),
    thumbKey("fp", 3, 132, 90, false, false),
    thumbKey("fp", 3, 132, 0, true, false),
    thumbKey("fp", 3, 132, 0, false, { level: 1 } as never),
  ])
    expect(other).not.toBe(base);
});
