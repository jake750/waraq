import { PRINT_DPI, PRINT_MAX_PIXELS, printScale } from "../../src/reader/print";

test("pages print at 150 dpi, and a huge page is drawn coarser to stay under the pixel limit", () => {
  // A4 in points.
  expect(printScale(595, 842)).toBeCloseTo(PRINT_DPI / 72);
  const s = printScale(3000, 4000);
  expect(3000 * s * 4000 * s).toBeCloseTo(PRINT_MAX_PIXELS, -3);
  expect(s).toBeLessThan(PRINT_DPI / 72);
});
