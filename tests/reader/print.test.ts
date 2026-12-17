import { PRINT_DPI, PRINT_MAX_PIXELS, printScale } from "../../src/reader/print";

test("pages print at 150 dpi, and a huge page is drawn coarser to stay under the pixel limit", () => {
  // A4 in points.
  expect(printScale(595, 842)).toBeCloseTo(PRINT_DPI / 72);
  const s = printScale(3000, 4000);
  expect(3000 * s * 4000 * s).toBeCloseTo(PRINT_MAX_PIXELS, -3);
  expect(s).toBeLessThan(PRINT_DPI / 72);
});

test("the sheet waits for each picture to load (or fail), without decoding it", async () => {
  const { loaded } = await import("../../src/reader/print");
  const fake = (complete: boolean) => {
    const on: Record<string, () => void> = {};
    const img = { complete, addEventListener: (t: string, f: () => void) => (on[t] = f), decode: () => Promise.reject(new Error("not used")) };
    return { img: img as unknown as HTMLImageElement, on };
  };
  await loaded(fake(true).img);
  const a = fake(false);
  let done = false;
  const p = loaded(a.img).then(() => (done = true));
  await Promise.resolve();
  expect(done).toBe(false);
  a.on.load();
  await p;
  const b = fake(false);
  const q = loaded(b.img);
  b.on.error();
  await q;
});
