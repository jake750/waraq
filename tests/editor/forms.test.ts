// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, PDFString, degrees } from "pdf-lib";
import { listFields, fillFields } from "../../src/editor/forms";
import type { EditorFonts } from "../../src/editor/write";
import { openPdf } from "../../src/pdf/openPdf";
import { fx } from "../helpers";

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts: EditorFonts = { arabic: woff("arabic"), latin: woff("latin") };

async function form(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  const f = pdf.getForm();
  f.createTextField("name").addToPage(page, { x: 50, y: 700, width: 300, height: 24 });
  f.createCheckBox("agree").addToPage(page, { x: 50, y: 650, width: 16, height: 16 });
  const city = f.createDropdown("city");
  city.addOptions(["Tunis", "Sfax", "صفاقس"]);
  city.addToPage(page, { x: 50, y: 600, width: 200, height: 24 });
  const size = f.createRadioGroup("size");
  size.addOptionToPage("S", page, { x: 50, y: 550, width: 16, height: 16 });
  size.addOptionToPage("L", page, { x: 80, y: 550, width: 16, height: 16 });
  return pdf.save();
}

test("lists every field with its kind, options and page", async () => {
  const fields = await listFields(await form());
  expect(fields.map((f) => [f.name, f.kind])).toEqual([
    ["name", "text"],
    ["agree", "check"],
    ["city", "dropdown"],
    ["size", "radio"],
  ]);
  expect(fields.find((f) => f.name === "city")?.options).toEqual(["Tunis", "Sfax", "صفاقس"]);
  expect(fields.find((f) => f.name === "size")?.options).toEqual(["S", "L"]);
  expect(fields.every((f) => f.page === 0)).toBe(true);
});

test("a PDF without a form has no fields", async () => {
  expect(await listFields(fx("office/sample-lo.pdf"))).toEqual([]);
});

test("filled values read back, Arabic included", async () => {
  const out = await fillFields(await form(), { name: "فراس Ben Ali", agree: true, city: "صفاقس", size: "L" }, fonts, { flatten: false });
  const back = Object.fromEntries((await listFields(out)).map((f) => [f.name, f.value]));
  expect(back).toEqual({ name: "فراس Ben Ali", agree: true, city: "صفاقس", size: "L" });
  const annots = await (await (await openPdf(out)).getPage(1)).getAnnotations();
  expect(annots.find((a) => a.fieldName === "name")?.hasAppearance).toBe(true);
});

test("flatten burns the values into the page and removes the fields", async () => {
  const out = await fillFields(await form(), { name: "مرحبا" }, fonts, { flatten: true });
  expect(await listFields(out)).toEqual([]);
  const doc = await openPdf(out);
  const text = (await (await doc.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join("");
  expect(text).toContain("مرحبا");
});

test("the input is not changed", async () => {
  const input = await form();
  const copy = input.slice();
  await fillFields(input, { name: "x" }, fonts, { flatten: true });
  expect(input).toEqual(copy);
});

test("flatten keeps going when a field has no appearance of its own", async () => {
  const pdf = await PDFDocument.load(await form());
  // An untouched field whose widget lost its /AP, as some generators write them.
  pdf.getForm().getField("city").acroField.getWidgets()[0].dict.delete(PDFName.of("AP"));
  const out = await fillFields(await pdf.save({ updateFieldAppearances: false }), { name: "x" }, fonts, { flatten: true });
  expect(await listFields(out)).toEqual([]);
});

test("a text field's MaxLen is listed and longer answers are cut to it", async () => {
  const pdf = await PDFDocument.load(await form());
  pdf.getForm().getTextField("name").setMaxLength(5);
  const bytes = await pdf.save();
  expect((await listFields(bytes)).find((f) => f.name === "name")?.maxLength).toBe(5);
  const out = await fillFields(bytes, { name: "abcdefgh" }, fonts, { flatten: false });
  expect((await listFields(out)).find((f) => f.name === "name")?.value).toBe("abcde");
});

test("standard calculate and format scripts are read from the fields, and a read-only total is written", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 400]);
  const form = pdf.getForm();
  const at = (y: number) => ({ x: 20, y, width: 120, height: 20 });
  form.createTextField("qty").addToPage(page, at(300));
  form.createTextField("price").addToPage(page, at(260));
  const total = form.createTextField("total");
  total.addToPage(page, at(220));
  total.enableReadOnly();
  const js = (code: string) => pdf.context.obj({ S: "JavaScript", JS: PDFString.of(code) });
  total.acroField.dict.set(PDFName.of("AA"), pdf.context.obj({ C: js("/** BVCALC qty * price EVCALC **/"), F: js('AFNumber_Format(2, 0, 0, 0, "", true);') }));
  const bytes = await pdf.save();

  const fields = await listFields(bytes);
  const t = fields.find((f) => f.name === "total")!;
  expect(t.calc).toEqual({ expr: "qty * price" });
  expect(t.format).toMatchObject({ decimals: 2 });
  expect(fields.find((f) => f.name === "qty")!.calc).toBeUndefined();

  const out = await fillFields(bytes, { qty: "3", price: "2.5", total: "7.50" }, fonts, { flatten: false });
  expect((await PDFDocument.load(out)).getForm().getTextField("total").getText()).toBe("7.50");
});

test("emptying a form leaves read-only and calculated fields alone", async () => {
  const { clearedValues } = await import("../../src/editor/forms");
  const f = (name: string, kind: "text" | "check" | "list" | "radio", extra = {}) => ({ name, kind, value: "x", page: 0, rect: { x: 0, y: 0, w: 1, h: 1 }, readOnly: false, ...extra });
  expect(
    clearedValues([f("a", "text"), f("b", "check"), f("c", "list"), f("d", "radio"), f("e", "text", { readOnly: true }), f("g", "text", { calc: { op: "sum", of: ["a"] } })] as never),
  ).toEqual({ a: "", b: false, c: [], d: "" });
});

/** The normal appearance content of a field's first widget in `bytes`. */
async function apOf(bytes: Uint8Array, name: string): Promise<string> {
  const { PDFRawStream, decodePDFRawStream } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes);
  const w = doc.getForm().getField(name).acroField.getWidgets()[0];
  const ap = doc.context.lookup(w.getNormalAppearance() as never);
  return ap instanceof PDFRawStream ? new TextDecoder("latin1").decode(ap.dict.get(PDFName.of("Filter")) ? decodePDFRawStream(ap).decode() : ap.contents) : "";
}

async function special(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([600, 800]);
  const f = pdf.getForm();
  const id = f.createTextField("id");
  id.setMaxLength(6);
  id.enableCombing();
  id.addToPage(page, { x: 50, y: 700, width: 120, height: 24 });
  const blue = f.createTextField("blue");
  blue.addToPage(page, { x: 50, y: 650, width: 200, height: 24 });
  blue.acroField.setDefaultAppearance("/Helv 10 Tf 0 0 1 rg");
  const auto = f.createTextField("auto");
  auto.addToPage(page, { x: 50, y: 600, width: 60, height: 20 });
  auto.acroField.setDefaultAppearance("/Helv 0 Tf 0 g");
  const list = f.createOptionList("list");
  list.addOptions(["Red", "Green", "Blue"]);
  list.addToPage(page, { x: 50, y: 500, width: 120, height: 60 });
  const turned = f.createTextField("turned");
  turned.addToPage(page, { x: 300, y: 500, width: 24, height: 150, rotate: degrees(90) });
  return pdf.save();
}

test("other readers see filled fields drawn the way the form asks", async () => {
  const out = await fillFields(await special(), { id: "123", blue: "Hello", auto: "A rather long value for a small box", list: ["Green"], turned: "Up" }, fonts, { flatten: false });
  // Comb: one character in each of the six cells (20pt wide), centred.
  const xs = [...(await apOf(out, "id")).matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g)].map((m) => Number(m[1]));
  expect(xs).toHaveLength(3);
  expect(xs.map((x) => Math.floor(x / 20))).toEqual([0, 1, 2]);
  // The field's own colour.
  expect(await apOf(out, "blue")).toMatch(/BT 0 0 1 rg/);
  // "Auto" size: the long value shrinks under 12pt to fit 56pt.
  const size = Number(/\/F\w+ ([\d.]+) Tf/.exec(await apOf(out, "auto"))![1]);
  expect(size).toBeLessThan(7);
  // A list box shows its new choice on a band.
  expect(await apOf(out, "list")).toMatch(/0\.6 0\.75 0\.85 rg .* re f/);
  // A widget turned a quarter turn is drawn turned.
  expect(await apOf(out, "turned")).toMatch(/q 0 1 -1 0 [\d.]+ 0 cm/);
});

test("default appearance colours: rgb, grey, cmyk", async () => {
  const { daColor } = await import("../../src/editor/forms");
  expect(daColor("/Helv 12 Tf 0 0 1 rg")).toEqual([0, 0, 1]);
  expect(daColor("0.5 g /Helv 0 Tf")).toEqual([0.5, 0.5, 0.5]);
  expect(daColor("/F1 9 Tf 0 0 0 1 k")).toEqual([0, 0, 0]);
  expect(daColor("/F1 9 Tf 1 0 0 0 k")).toEqual([0, 1, 1]);
  expect(daColor("")).toEqual([0, 0, 0]);
});
