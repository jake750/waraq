// Fillable forms (AcroForm): list the fields, fill them, optionally flatten.
// Text and choice appearances are drawn with the editor fonts and the same bidi layout as text
// boxes, so Arabic and mixed Arabic/Latin values look right in every reader (pdf-lib's own
// appearances use one WinAnsi or one fontkit font and break both).

import {
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFRawStream,
  PDFString,
  decodePDFRawStream,
  PDFDropdown,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFTextField,
  type PDFField,
  type PDFFont,
  type PDFWidgetAnnotation,
} from "pdf-lib";
import { loadPdf } from "../tools/pages";
import { paragraphRtl } from "./bidi";
import { embedFonts, lineLayout, shaperText, wrap, type EditorFonts, type Fonts } from "./write";
import { parseCalc, parseFormat, type Calc, type NumberFormat } from "./calc";
import { rgbOfArray } from "./annots";
import type { Rgb } from "./marks";

export type FieldKind = "text" | "check" | "radio" | "dropdown" | "list";
export type FieldValue = string | boolean | string[];
export type Field = {
  name: string;
  kind: FieldKind;
  value: FieldValue;
  options?: string[];
  page: number;
  /** First widget, PDF user space, bottom-left x,y. */
  rect: { x: number; y: number; w: number; h: number };
  readOnly: boolean;
  multiline?: boolean;
  /** Text fields: the most characters the field accepts (/MaxLen). */
  maxLength?: number;
  /** Filled in from other fields (a standard calculate script, read as data, never run). */
  calc?: Calc;
  format?: NumberFormat;
};

/** The text of a field's additional-action script (`C` calculate, `F` format), or "". Never run. */
function script(f: PDFField, key: "C" | "F"): string {
  const aa = f.acroField.dict.lookup(PDFName.of("AA"));
  const action = aa instanceof PDFDict ? aa.lookup(PDFName.of(key)) : undefined;
  const js = action instanceof PDFDict ? action.lookup(PDFName.of("JS")) : undefined;
  if (js instanceof PDFString || js instanceof PDFHexString) return js.decodeText();
  if (js instanceof PDFRawStream) {
    try {
      return new TextDecoder("latin1").decode(decodePDFRawStream(js).decode());
    } catch {
      return "";
    }
  }
  return "";
}

function kindOf(f: PDFField): FieldKind | null {
  if (f instanceof PDFTextField) return "text";
  if (f instanceof PDFCheckBox) return "check";
  if (f instanceof PDFRadioGroup) return "radio";
  if (f instanceof PDFDropdown) return "dropdown";
  if (f instanceof PDFOptionList) return "list";
  return null; // buttons, signatures
}

function valueOf(f: PDFField): FieldValue {
  if (f instanceof PDFTextField) return f.getText() ?? "";
  if (f instanceof PDFCheckBox) return f.isChecked();
  if (f instanceof PDFRadioGroup) return f.getSelected() ?? "";
  if (f instanceof PDFDropdown) return f.getSelected()[0] ?? "";
  if (f instanceof PDFOptionList) return f.getSelected();
  return "";
}

function pageIndex(pdf: PDFDocument): (w: PDFWidgetAnnotation, ref?: PDFRef) => number {
  const pages = pdf.getPages();
  const byRef = new Map<string, number>();
  pages.forEach((p, i) => byRef.set(p.ref.toString(), i));
  const byAnnot = new Map<string, number>();
  pages.forEach((p, i) => p.node.Annots()?.asArray().forEach((r) => byAnnot.set(r.toString(), i)));
  return (w, ref) => {
    const p = w.P();
    if (p && byRef.has(p.toString())) return byRef.get(p.toString())!;
    if (ref && byAnnot.has(ref.toString())) return byAnnot.get(ref.toString())!;
    return 0;
  };
}

function refFinder(pdf: PDFDocument): (w: PDFWidgetAnnotation) => PDFRef | undefined {
  const byDict = new Map<unknown, PDFRef>();
  for (const [r, obj] of pdf.context.enumerateIndirectObjects()) byDict.set(obj, r);
  return (w) => byDict.get(w.dict);
}

/** `parsed`: the same document already loaded (its fields and widgets intact), to skip a parse. */
export async function listFields(bytes: Uint8Array, parsed?: PDFDocument): Promise<Field[]> {
  const pdf = parsed ?? (await loadPdf(bytes.slice()));
  if (!pdf.catalog.has(PDFName.of("AcroForm"))) return [];
  const where = pageIndex(pdf);
  const refOf = refFinder(pdf);
  const out: Field[] = [];
  for (const f of pdf.getForm().getFields()) {
    const kind = kindOf(f);
    if (!kind) continue;
    const w = f.acroField.getWidgets()[0];
    if (!w) continue;
    const ref = refOf(w);
    const r = w.getRectangle();
    const field: Field = {
      name: f.getName(),
      kind,
      value: valueOf(f),
      page: where(w, ref),
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      readOnly: f.isReadOnly(),
    };
    if (f instanceof PDFRadioGroup || f instanceof PDFDropdown || f instanceof PDFOptionList) field.options = f.getOptions();
    if (f instanceof PDFTextField) {
      field.multiline = f.isMultiline();
      const max = f.getMaxLength();
      if (max !== undefined) field.maxLength = max;
      const calc = parseCalc(script(f, "C"));
      if (calc) field.calc = calc;
      const format = parseFormat(script(f, "F"));
      if (format) field.format = format;
    }
    out.push(field);
  }
  return out;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** How a field's text is set: its default appearance's size (0 = fit the box) and colour, comb cells, the widget's turn. */
type TextLook = { multiline: boolean; align: 0 | 1 | 2; size: number; color?: Rgb; comb?: number; rotate?: number };

/**
 * The widget's turn (/MK /R) as a matrix put before the content, and the box the content is laid
 * out in (width and height swapped for a quarter turn), as other readers draw a turned field.
 */
function turned(w: number, h: number, rotate = 0): { cm: string; w: number; h: number } {
  const r = ((Math.round(rotate / 90) * 90) % 360 + 360) % 360;
  if (r === 90) return { cm: `0 1 -1 0 ${fmt(w)} 0 cm `, w: h, h: w };
  if (r === 180) return { cm: `-1 0 0 -1 ${fmt(w)} ${fmt(h)} cm `, w, h };
  if (r === 270) return { cm: `0 -1 1 0 0 ${fmt(h)} cm `, w: h, h: w };
  return { cm: "", w, h };
}

/** The colour of a default appearance string ("0 0 1 rg", "0.5 g", "0 0 0 1 k"), black when it has none. */
export function daColor(da: string): Rgb {
  const n = "([-\\d.]+)";
  const rg = new RegExp(`${n}\\s+${n}\\s+${n}\\s+rg(?:\\s|$)`).exec(da);
  if (rg) return [Number(rg[1]), Number(rg[2]), Number(rg[3])];
  const k = new RegExp(`${n}\\s+${n}\\s+${n}\\s+${n}\\s+k(?:\\s|$)`).exec(da);
  if (k) return rgbOfArray([Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4])])!;
  const g = new RegExp(`${n}\\s+g(?:\\s|$)`).exec(da);
  return g ? [Number(g[1]), Number(g[1]), Number(g[1])] : [0, 0, 0];
}

const colorOps = (c: Rgb | undefined) => (c ? `${c.map(fmt).join(" ")} rg` : "0 g");

/** A /Tx appearance stream for `text` inside a w×h widget. */
function textAppearance(pdf: PDFDocument, fonts: Fonts, text: string, bw: number, bh: number, o: TextLook): PDFRef {
  const { cm, w, h } = turned(bw, bh, o.rotate);
  const pad = 2;
  const inner = w - pad * 2;
  // A DA size of 0 means "auto"; some writers (pdf-lib among them) store a size fitted to the
  // widget height, which is far too big for wrapped text, so cap it to what fits.
  const fit = o.multiline ? 16 : Math.max(6, h * 0.7);
  let size = Math.min(o.size || (o.multiline ? 11 : Math.min(12, h * 0.62)), fit);
  const keys = new Map([
    [fonts.arabic, "FAr"],
    [fonts.latin, "FLa"],
  ]);
  const ops: string[] = [];
  const show = (p: { font: PDFFont; text: string; rtl: boolean }, x: number, y: number) =>
    ops.push(`/${keys.get(p.font)} ${fmt(size)} Tf 1 0 0 1 ${fmt(x)} ${fmt(y)} Tm ${p.font.encodeText(shaperText(p.text, p.rtl)).toString()} Tj`);
  const oneLine = text.replace(/\n/g, " ");
  if (o.comb && !o.multiline) {
    // A comb field: one character in the middle of each of its cells, from the left.
    const cell = w / o.comb;
    size = Math.min(size, cell * 1.2);
    const y = (h - size) / 2 + size * 0.22;
    [...oneLine].slice(0, o.comb).forEach((ch, i) => {
      const { ps, width } = lineLayout(ch, false, size, fonts);
      if (ps[0]) show(ps[0], i * cell + (cell - width) / 2, y);
    });
  } else {
    // A one-line field sized "auto" shrinks its text until it fits the width.
    if (!o.multiline && !o.size) {
      const width = lineLayout(oneLine, paragraphRtl(oneLine), size, fonts).width;
      if (width > inner) size = Math.max(4, (size * inner) / width);
    }
    const lh = size * 1.3;
    const paras = o.multiline ? text.split("\n") : [oneLine];
    let row = 0;
    for (const para of paras) {
      const rtl = paragraphRtl(para);
      const lines = o.multiline ? wrap(para, inner, size, fonts, rtl) : [para];
      for (const line of lines) {
        const { ps, widths, width } = lineLayout(line, rtl, size, fonts);
        const start = o.align === 1 ? (inner - width) / 2 : o.align === 2 || (o.align === 0 && rtl) ? inner - width : 0;
        let x = pad + (o.multiline ? Math.max(0, start) : start);
        const y = o.multiline ? h - pad - size - row * lh : (h - size) / 2 + size * 0.22;
        ps.forEach((p, i) => {
          show(p, x, y);
          x += widths[i];
        });
        row++;
      }
    }
  }
  const content = `/Tx BMC q ${cm}${pad} ${pad} ${fmt(w - pad * 2)} ${fmt(h - pad * 2)} re W n BT ${colorOps(o.color)} ${ops.join(" ")} ET Q EMC`;
  return formStream(pdf, fonts, content, bw, bh);
}

/**
 * A list box's appearance: its options a row each, the chosen ones on a blue band, scrolled so the
 * first chosen one shows (pdf-lib leaves a list's old picture when its choice changes).
 */
function listAppearance(pdf: PDFDocument, fonts: Fonts, options: string[], chosen: string[], bw: number, bh: number, o: TextLook): PDFRef {
  const { cm, w, h } = turned(bw, bh, o.rotate);
  const pad = 2;
  const size = Math.min(o.size || 11, 16);
  const lh = size * 1.3;
  const rows = Math.max(1, Math.floor((h - pad * 2) / lh));
  const first = options.findIndex((s) => chosen.includes(s));
  const top = first < rows ? 0 : Math.min(first, Math.max(0, options.length - rows));
  const keys = new Map([
    [fonts.arabic, "FAr"],
    [fonts.latin, "FLa"],
  ]);
  const bands: string[] = [];
  const ops: string[] = [];
  options.slice(top, top + rows + 1).forEach((opt, i) => {
    const yTop = h - pad - i * lh;
    if (chosen.includes(opt)) bands.push(`${fmt(pad)} ${fmt(yTop - lh)} ${fmt(w - pad * 2)} ${fmt(lh)} re`);
    const rtl = paragraphRtl(opt);
    const { ps, widths, width } = lineLayout(opt, rtl, size, fonts);
    let x = pad + 1 + (rtl ? Math.max(0, w - pad * 2 - 2 - width) : 0);
    const y = yTop - lh + (lh - size) / 2 + size * 0.22;
    ps.forEach((p, k) => {
      ops.push(`/${keys.get(p.font)} ${fmt(size)} Tf 1 0 0 1 ${fmt(x)} ${fmt(y)} Tm ${p.font.encodeText(shaperText(p.text, p.rtl)).toString()} Tj`);
      x += widths[k];
    });
  });
  const band = bands.length ? `0.6 0.75 0.85 rg ${bands.join(" ")} f ` : "";
  const content = `/Tx BMC q ${cm}${pad} ${pad} ${fmt(w - pad * 2)} ${fmt(h - pad * 2)} re W n ${band}BT ${colorOps(o.color)} ${ops.join(" ")} ET Q EMC`;
  return formStream(pdf, fonts, content, bw, bh);
}

function formStream(pdf: PDFDocument, fonts: Fonts, content: string, w: number, h: number): PDFRef {
  const stream = pdf.context.flateStream(content, {
    Type: "XObject",
    Subtype: "Form",
    BBox: [0, 0, w, h],
    Resources: { Font: { FAr: fonts.arabic.ref, FLa: fonts.latin.ref } },
  });
  return pdf.context.register(stream);
}

/** A widget's look from its default appearance (its own, or its field's) and its turn. */
function lookOf(f: PDFTextField | PDFDropdown | PDFOptionList, w: PDFWidgetAnnotation): Pick<TextLook, "size" | "color" | "rotate"> {
  let da = "";
  try {
    da = w.getDefaultAppearance() ?? f.acroField.getDefaultAppearance() ?? "";
  } catch {
    // a malformed DA: the defaults below
  }
  const m = /(\d+(?:\.\d+)?)\s+Tf/.exec(da);
  return { size: m ? Number(m[1]) : 0, color: daColor(da), rotate: w.getAppearanceCharacteristics()?.getRotation() ?? 0 };
}

function drawAppearance(pdf: PDFDocument, fonts: Fonts, f: PDFTextField | PDFDropdown, text: string) {
  const multiline = f instanceof PDFTextField && f.isMultiline();
  const q = f instanceof PDFTextField ? f.acroField.getQuadding() ?? 0 : 0;
  const max = f instanceof PDFTextField ? f.getMaxLength() : undefined;
  const comb = f instanceof PDFTextField && f.isCombed() && max ? max : undefined;
  for (const w of f.acroField.getWidgets()) {
    const r = w.getRectangle();
    const ap = textAppearance(pdf, fonts, text, r.width, r.height, { multiline, align: (q as 0 | 1 | 2) ?? 0, comb, ...lookOf(f, w) });
    w.setNormalAppearance(ap);
  }
}

function drawList(pdf: PDFDocument, fonts: Fonts, f: PDFOptionList) {
  for (const w of f.acroField.getWidgets()) {
    const r = w.getRectangle();
    w.setNormalAppearance(listAppearance(pdf, fonts, f.getOptions(), f.getSelected(), r.width, r.height, { multiline: false, align: 0, ...lookOf(f, w) }));
  }
}

/** True when pdf-lib's flatten can find a normal appearance stream for this widget. */
function hasAppearance(f: PDFField, w: PDFWidgetAnnotation): boolean {
  let ap;
  try {
    ap = w.getNormalAppearance();
  } catch {
    return false;
  }
  if (ap instanceof PDFRef) return true;
  if (!(f instanceof PDFCheckBox || f instanceof PDFRadioGroup)) return false;
  const value = f.acroField.getValue();
  return ap.get(value) instanceof PDFRef || ap.get(PDFName.of("Off")) instanceof PDFRef;
}

/** Fills the named fields; read-only and unknown names are skipped. Returns a new PDF. */
export async function fillFields(
  input: Uint8Array,
  values: Record<string, FieldValue>,
  fonts: EditorFonts,
  opts: { flatten: boolean },
): Promise<Uint8Array> {
  const pdf = await loadPdf(input.slice());
  const form = pdf.getForm();
  let embedded: Fonts | undefined;
  const textFonts = async () => (embedded ??= await embedFonts(pdf, fonts));
  for (const f of form.getFields()) {
    // Read-only fields are left as they are, except calculated ones: their result is written.
    if (!(f.getName() in values) || (f.isReadOnly() && !parseCalc(script(f, "C")))) continue;
    const v = values[f.getName()];
    if (f instanceof PDFTextField) {
      const max = f.getMaxLength();
      const s = [...String(v ?? "")].slice(0, max ?? Infinity).join("");
      f.setText(s);
      drawAppearance(pdf, await textFonts(), f, s);
    } else if (f instanceof PDFCheckBox) {
      if (v) f.check();
      else f.uncheck();
    } else if (f instanceof PDFRadioGroup) {
      if (typeof v === "string" && f.getOptions().includes(v)) f.select(v);
      else if (!v) f.clear();
    } else if (f instanceof PDFDropdown) {
      const s = String(v ?? "");
      if (s && !f.getOptions().includes(s) && !f.isEditable()) continue;
      if (s) f.select(s);
      else f.clear();
      drawAppearance(pdf, await textFonts(), f, s);
    } else if (f instanceof PDFOptionList) {
      const list = (Array.isArray(v) ? v : [String(v)]).filter((s) => f.getOptions().includes(s));
      if (list.length) f.select(list);
      else f.clear();
      drawList(pdf, await textFonts(), f);
    }
  }
  if (opts.flatten) {
    // pdf-lib's flatten throws on a widget with no usable normal appearance, which real-world forms have.
    for (const f of form.getFields())
      for (const w of f.acroField.getWidgets()) {
        if (hasAppearance(f, w)) continue;
        if (f instanceof PDFTextField) drawAppearance(pdf, await textFonts(), f, f.getText() ?? "");
        else if (f instanceof PDFDropdown) drawAppearance(pdf, await textFonts(), f, f.getSelected()[0] ?? "");
        else if (f instanceof PDFOptionList) drawList(pdf, await textFonts(), f);
        if (!hasAppearance(f, w)) {
          const r = w.getRectangle();
          w.setNormalAppearance(pdf.context.register(pdf.context.formXObject([], { BBox: [0, 0, r.width, r.height] })));
        }
      }
    form.flatten({ updateFieldAppearances: false });
  }
  return pdf.save({ updateFieldAppearances: false });
}

/** Every field that can be changed, emptied: unticked, nothing chosen, no text (calculated ones left alone). */
export function clearedValues(fields: Field[]): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  for (const f of fields) {
    if (f.readOnly || f.calc) continue;
    out[f.name] = f.kind === "check" ? false : f.kind === "list" ? [] : "";
  }
  return out;
}
