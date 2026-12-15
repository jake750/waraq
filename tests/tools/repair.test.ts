import { PDFDocument, PDFName } from "pdf-lib";
import { fromHeader, repairPdf } from "../../src/tools/repair";
import { openPdf } from "../../src/pdf/openPdf";

const enc = new TextEncoder();
async function sample(pages = 3) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i++) pdf.addPage([300, 400]).drawText(`page ${i + 1}`, { x: 20, y: 300 });
  return pdf.save({ useObjectStreams: false });
}
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, (at += p.length) - p.length);
  return out;
};
const textOf = async (bytes: Uint8Array, page: number) =>
  ((await (await (await openPdf(bytes)).getPage(page)).getTextContent()).items as { str: string }[]).map((i) => i.str).join("");

test("junk before the header is dropped", async () => {
  const good = await sample();
  expect(fromHeader(join(enc.encode("HTTP/1.1 200 OK\r\n\r\n"), good))).toEqual(good);
  const r = await repairPdf(join(enc.encode("garbage"), good));
  expect(r).toMatchObject({ how: "rewritten", pages: 3 });
  expect(await textOf(r.bytes, 2)).toBe("page 2");
});

test("a broken cross-reference table and a lost tail", async () => {
  const good = await sample();
  // One char per byte (TextDecoder's "latin1" is really windows-1252 and would change bytes).
  const s = Array.from(good, (c) => String.fromCharCode(c)).join("");
  const xref = s.lastIndexOf("xref");
  const broken = Uint8Array.from(s.slice(0, xref) + "xref\n0 1 bogus\ntrailer\n<<>>\nstartxref\n999999\n%%EOF", (c) => c.charCodeAt(0));
  const r = await repairPdf(broken);
  expect(r.pages).toBe(3);
  expect(await textOf(r.bytes, 3)).toBe("page 3");
});

test("a page tree that no longer leads to the pages is rebuilt from them", async () => {
  const pdf = await PDFDocument.load(await sample(), { updateMetadata: false });
  const pages = pdf.catalog.lookup(PDFName.of("Pages")) as import("pdf-lib").PDFDict;
  pages.set(PDFName.of("Kids"), pdf.context.obj([]));
  pages.set(PDFName.of("Count"), pdf.context.obj(0));
  // (pdf-lib would add a blank page to a file with none)
  const r = await repairPdf(await pdf.save({ useObjectStreams: false, addDefaultPage: false }));
  expect(r).toMatchObject({ how: "tree", pages: 3 });
  expect(await textOf(r.bytes, 1)).toBe("page 1");
});

test("what can't be read at all goes to the rebuild, or fails", async () => {
  const junk = enc.encode("%PDF-1.7\nthis is not a pdf at all");
  await expect(repairPdf(junk)).rejects.toThrow();
  const r = await repairPdf(junk, async () => ({ bytes: new Uint8Array([1]), pages: 2 }));
  expect(r).toMatchObject({ how: "pictures", pages: 2 });
});

test("a file cut off half-way keeps the pages it still has", async () => {
  const { readFileSync } = await import("node:fs");
  const r = await repairPdf(new Uint8Array(readFileSync("fixtures/truncated.pdf")));
  expect(r.pages).toBeGreaterThan(0);
  expect((await openPdf(r.bytes)).numPages).toBe(r.pages);
});
