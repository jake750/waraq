import { PDFArray, PDFDocument, PDFName } from "pdf-lib";
import { stripComments } from "../../src/pdf/stripComments";

async function annotated(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const ctx = doc.context;
  const annot = (sub: string) => ctx.register(ctx.obj({ Type: "Annot", Subtype: sub, Rect: [10, 10, 50, 50] }));
  page.node.set(PDFName.of("Annots"), ctx.obj([annot("Highlight"), annot("Link"), annot("Text"), annot("Widget"), annot("Popup")]));
  return doc.save();
}

const subtypes = async (bytes: Uint8Array) => {
  const doc = await PDFDocument.load(bytes);
  const annots = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray);
  return annots.asArray().map((r) => (doc.context.lookup(r) as never as { lookup(n: PDFName): PDFName }).lookup(PDFName.of("Subtype")).decodeText());
};

test("comments go, links and form fields stay", async () => {
  expect(await subtypes(await stripComments(await annotated()))).toEqual(["Link", "Widget"]);
});

test("a file with no comments comes back as it was", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = await doc.save();
  expect(await stripComments(bytes)).toBe(bytes);
});
