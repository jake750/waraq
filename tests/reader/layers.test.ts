import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import { listLayers, setLayer } from "../../src/reader/layers";
import { openPdf } from "../../src/pdf/openPdf";

async function layered() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([200, 200]);
  const ctx = pdf.context;
  const ocg = ctx.register(ctx.obj({ Type: "OCG", Name: PDFString.of("Notes layer") }));
  pdf.catalog.set(PDFName.of("OCProperties"), ctx.obj({ OCGs: [ocg], D: { ON: [ocg], Order: [ocg] } }));
  const props = ctx.obj({ oc1: ocg });
  page.node.Resources()!.set(PDFName.of("Properties"), props);
  page.node.set(PDFName.of("Contents"), ctx.register(ctx.stream("/OC /oc1 BDC 0 0 1 rg 10 10 50 50 re f EMC")));
  await pdf.attach(new TextEncoder().encode("a,b\n1,2"), "data.csv", { mimeType: "text/csv" });
  return pdf.save();
}

test("a document's layers are listed and can be hidden", async () => {
  const doc = await openPdf(await layered());
  const [l] = await listLayers(doc);
  expect(l).toMatchObject({ name: "Notes layer", visible: true });
  await setLayer(doc, l.id, false);
  expect((await listLayers(doc))[0].visible).toBe(false);
});

test("files attached to a document are found with their contents", async () => {
  const doc = await openPdf(await layered());
  const a = await doc.getAttachments();
  const [id, f] = [...a!][0];
  const bytes = f.content ?? (await doc.getAttachmentContent(id));
  expect(f.filename).toBe("data.csv");
  expect(new TextDecoder().decode(bytes!)).toBe("a,b\n1,2");
});
