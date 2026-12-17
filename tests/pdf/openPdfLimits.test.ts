import { expect, test, vi } from "vitest";

const seen: Record<string, unknown>[] = [];
vi.mock("pdfjs-dist", () => ({
  getDocument: (opts: Record<string, unknown>) => {
    seen.push(opts);
    return { promise: Promise.reject(new Error("stop")), destroy: () => Promise.resolve() };
  },
}));

test("pdf.js is told the largest picture to decode", async () => {
  const { openPdf, MAX_IMAGE_PIXELS } = await import("../../src/pdf/openPdf");
  await openPdf(new Uint8Array([1])).catch(() => {});
  expect(seen[0]?.maxImageSize).toBe(MAX_IMAGE_PIXELS);
  expect(MAX_IMAGE_PIXELS).toBeGreaterThan(9921 * 14031); // a 600 dpi A2 scan still decodes
});
