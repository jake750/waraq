import { PDFDocument, rgb, cmyk } from "pdf-lib";
import { cmykGray, grayContent, grayscalePdf, rgbGray } from "../../src/tools/grayscale";
import { pageContent } from "../../src/editor/unprint";

test("colour operators become grey ones, other content is untouched", () => {
  const spaces = (n: string) => (n === "CS0" ? 3 : n === "CS1" ? 4 : 0);
  const out = grayContent("q 1 0 0 rg 0 0 1 RG 0 0 0 1 k BT (red) Tj ET /CS0 cs 0 1 0 sc /P1 scn /CS1 CS 0 0 0 0 SCN /Indexed0 cs 3 sc Q", spaces);
  expect(out).toBe("q 0.299 g 0.114 G 0 g BT (red) Tj ET /DeviceGray cs 0.587 sc /P1 scn /DeviceGray CS 1 SCN /Indexed0 cs 3 sc Q");
  expect(rgbGray(1, 1, 1)).toBeCloseTo(1);
  expect(cmykGray(0, 0, 0, 0.5)).toBeCloseTo(0.5);
});

test("a whole file: pages and their pictures go grey, the text stays", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([200, 200]);
  page.drawRectangle({ x: 10, y: 10, width: 50, height: 50, color: rgb(1, 0, 0), borderColor: cmyk(0, 1, 1, 0), borderWidth: 2 });
  page.drawText("Hello", { x: 20, y: 150, color: rgb(0, 0, 1) });
  // A 2×1 RGB picture (red, green) stored as Flate.
  const img = pdf.context.flateStream(new Uint8Array([255, 0, 0, 0, 255, 0]), { Type: "XObject", Subtype: "Image", Width: 2, Height: 1, ColorSpace: "DeviceRGB", BitsPerComponent: 8 });
  const ref = pdf.context.register(img);
  page.node.setXObject(pdf.context.obj("Im9") as never, ref);
  const jpegCalls: number[] = [];
  const res = await grayscalePdf(await pdf.save(), async (j) => (jpegCalls.push(j.length), null));
  expect(res.pictures).toBe(1);
  const out = await PDFDocument.load(res.bytes);
  const content = pageContent(out, out.getPage(0))!;
  expect(content).not.toMatch(/\brg\b|\bRG\b|\bk\b|\bK\b/);
  expect(content).toContain("Tj");
  const { samples } = await import("../../src/tools/images");
  let gray: Uint8Array | null = null;
  for (const [, o] of out.context.enumerateIndirectObjects())
    if (o instanceof (await import("pdf-lib")).PDFRawStream && String(o.dict.get((await import("pdf-lib")).PDFName.of("Subtype"))) === "/Image") gray = samples(o, 2, 1);
  expect([...gray!]).toEqual([76, 150]);
  expect(jpegCalls).toEqual([]);
});
