import { PDFDocument } from "pdf-lib";
import { addFields, fieldName, parseOptions } from "../../src/editor/newFields";
import { listFields } from "../../src/editor/forms";
import { openPdf } from "../../src/pdf/openPdf";

test("names are made safe and kept apart; choices are split", () => {
  expect(fieldName("a.b", new Set(), "x")).toBe("a_b");
  expect(fieldName("Name", new Set(["Name", "Name 2"]), "x")).toBe("Name 3");
  expect(fieldName("  ", new Set(), "Field 1")).toBe("Field 1");
  expect(parseOptions("نعم، لا\nربما, نعم")).toEqual(["نعم", "لا", "ربما"]);
});

test("every kind of new field is written and reads back as a field", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  pdf.getForm().createTextField("Name").addToPage(page, { x: 10, y: 360, width: 100, height: 20 });
  const box = (y: number) => ({ x: 20, y, w: 120, h: 20 });
  const used = addFields(pdf, [
    { page, box: box(320), field: { kind: "text", name: "Name" } },
    { page, box: box(280), field: { kind: "multiline", name: "Notes" } },
    { page, box: { x: 20, y: 250, w: 14, h: 14 }, field: { kind: "check", name: "Agree" } },
    { page, box: box(210), field: { kind: "dropdown", name: "City", options: ["Oran", "Algiers"] } },
    { page, box: { x: 20, y: 180, w: 14, h: 14 }, field: { kind: "radio", name: "Size", choice: "S" } },
    { page, box: { x: 60, y: 180, w: 14, h: 14 }, field: { kind: "radio", name: "Size", choice: "L" } },
    { page, box: box(120), field: { kind: "signature", name: "Signed" } },
  ]);
  expect(used).toEqual(["Name 2", "Notes", "Agree", "City", "Size", "Signed"]);
  const bytes = await pdf.save();
  const fields = await listFields(bytes);
  const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
  expect(byName["Name 2"].kind).toBe("text");
  expect(byName.Notes.multiline).toBe(true);
  expect(byName.Agree.kind).toBe("check");
  expect(byName.City.options).toEqual(["Oran", "Algiers"]);
  expect(byName.Size).toMatchObject({ kind: "radio", options: ["S", "L"] });
  const annots = await (await (await openPdf(bytes)).getPage(1)).getAnnotations();
  expect(annots.find((a: { fieldName?: string }) => a.fieldName === "Signed")?.fieldType).toBe("Sig");
});

test("a field box drawn in the editor is saved as a field, even when the rest is flattened", async () => {
  const { readFileSync } = await import("node:fs");
  const { writeMarks } = await import("../../src/editor/write");
  const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]);
  const out = await writeMarks(
    await pdf.save(),
    [
      { id: "f", page: 0, kind: "rect", a: [20, 200], b: [200, 230], color: [0.45, 0.3, 0.8], width: 1, dash: true, field: { kind: "text", name: "الاسم" } },
      { id: "r", page: 0, kind: "rect", a: [20, 20], b: [60, 60], color: [1, 0, 0], width: 2 },
    ],
    { arabic: woff("arabic"), latin: woff("latin") },
    { flatten: true },
  );
  const fields = await listFields(out);
  expect(fields.map((f) => [f.name, f.kind])).toEqual([["الاسم", "text"]]);
  // (pdf-lib widens the widget by half its border)
  const r = fields[0].rect;
  expect([r.x, r.y, r.w, r.h].map(Math.round)).toEqual([20, 200, 181, 31]);
});
