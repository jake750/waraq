import { PDFDocument, PDFName, PDFString, StandardFonts } from "pdf-lib";
import { checkAccessibility, fieldWords, fixAccessibility } from "../../src/tools/accessibility";
import { fx } from "../helpers";

const byId = (r: { id: string; ok: boolean; count?: number }[]) => Object.fromEntries(r.map((x) => [x.id, x.count ?? x.ok]));

async function plain(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  page.drawText("Hello", { font: await doc.embedFont(StandardFonts.Helvetica) });
  const form = doc.getForm();
  form.createTextField("first_name").addToPage(page, { x: 50, y: 50 });
  form.createTextField("form1[0].Phone").addToPage(page, { x: 50, y: 100 });
  return doc.save();
}

test("an untitled, untagged file with a standard font and bare fields", async () => {
  const r = byId(await checkAccessibility(await plain(), { pages: 1, textless: 0 }));
  expect(r).toMatchObject({ title: false, showTitle: false, lang: false, tags: false, figureAlt: 0, text: 0, fieldTips: 2 });
  expect(r.fonts).toBeGreaterThan(0); // Helvetica isn't embedded
});

test("scanned pages are counted from what the caller read", async () => {
  const r = byId(await checkAccessibility(await plain(), { pages: 3, textless: 2 }));
  expect(r.text).toBe(2);
});

test("a tagged picture without alt text is found", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const ctx = doc.context;
  const fig = ctx.obj({ S: "Figure" });
  const named = ctx.obj({ S: "Figure", Alt: PDFString.of("A chart") });
  doc.catalog.set(PDFName.of("StructTreeRoot"), ctx.obj({ Type: "StructTreeRoot", K: [ctx.register(fig), ctx.register(named)] }));
  doc.catalog.set(PDFName.of("MarkInfo"), ctx.obj({ Marked: true }));
  const r = byId(await checkAccessibility(await doc.save(), { pages: 1, textless: 0 }));
  expect(r).toMatchObject({ tags: true, figureAlt: 1 });
});

test("the fix sets title, window title, language and field descriptions", async () => {
  const fixed = await fixAccessibility(await plain(), { title: "Report", lang: "ar" });
  const r = byId(await checkAccessibility(fixed, { pages: 1, textless: 0 }));
  expect(r).toMatchObject({ title: true, showTitle: true, lang: true, fieldTips: 0 });
  const doc = await PDFDocument.load(fixed);
  expect(doc.getTitle()).toBe("Report");
});

test("an existing title is kept", async () => {
  const d = await PDFDocument.load(fx("arabic-book.pdf"));
  d.setTitle("Mine");
  const fixed = await fixAccessibility(await d.save(), { title: "Other", lang: "ar" });
  expect((await PDFDocument.load(fixed)).getTitle()).toBe("Mine");
});

test("field names as words", () => {
  expect(fieldWords("first_name")).toBe("first name");
  expect(fieldWords("form1[0].Phone")).toBe("Phone");
  expect(fieldWords("homeAddress")).toBe("home Address");
});
