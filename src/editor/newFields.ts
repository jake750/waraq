// New form fields drawn in the editor: text (one line or several), check box, drop-down list,
// radio button (boxes with the same name are one group, each its own choice) and signature.
// They are written as real AcroForm fields, so the file can be filled in here or in any reader.

import { PDFHexString, rgb, type PDFDocument, type PDFPage } from "pdf-lib";

export type NewFieldKind = "text" | "multiline" | "check" | "dropdown" | "radio" | "signature";
/** `options`: the choices of a drop-down; `choice`: this radio button's value within its group. */
export type NewField = { kind: NewFieldKind; name: string; options?: string[]; choice?: string };

/** A field name the file can take: no dots (they mean nesting), and not one already used. */
export function fieldName(want: string, taken: Set<string>, fallback: string): string {
  const base = want.trim().replace(/\./g, "_").replace(/\s+/g, " ") || fallback;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

/** The choices typed for a drop-down, one per line or separated by commas. */
export const parseOptions = (text: string): string[] => [...new Set(text.split(/[\n,،]/).map((s) => s.trim()).filter(Boolean))];

const BORDER = rgb(0.55, 0.58, 0.65);

/**
 * Adds the fields (`box`: PDF user space, bottom-left x,y) to the document. Radio buttons sharing
 * a name join one group. Returns the names used.
 */
export function addFields(pdf: PDFDocument, fields: { page: PDFPage; box: { x: number; y: number; w: number; h: number }; field: NewField }[]): string[] {
  const form = pdf.getForm();
  const taken = new Set(form.getFields().map((f) => f.getName()));
  const groups = new Map<string, ReturnType<typeof form.createRadioGroup>>();
  const used: string[] = [];
  fields.forEach(({ page, box, field }, i) => {
    const at = { x: box.x, y: box.y, width: Math.max(box.w, 8), height: Math.max(box.h, 8), borderColor: BORDER, borderWidth: 1 };
    if (field.kind === "radio") {
      const key = field.name.trim().replace(/\./g, "_") || "Choice";
      let group = groups.get(key);
      if (!group) {
        const name = fieldName(key, taken, "Choice");
        taken.add(name);
        used.push(name);
        group = form.createRadioGroup(name);
        groups.set(key, group);
      }
      const options = new Set(group.getOptions());
      let choice = field.choice?.trim() || `${options.size + 1}`;
      for (let n = 2; options.has(choice); n++) choice = `${field.choice?.trim() || options.size + 1} ${n}`;
      group.addOptionToPage(choice, page, at);
      return;
    }
    const name = fieldName(field.name, taken, `Field ${i + 1}`);
    taken.add(name);
    used.push(name);
    switch (field.kind) {
      case "text":
      case "multiline": {
        const f = form.createTextField(name);
        if (field.kind === "multiline") f.enableMultiline();
        f.addToPage(page, at);
        break;
      }
      case "check":
        form.createCheckBox(name).addToPage(page, at);
        break;
      case "dropdown": {
        const f = form.createDropdown(name);
        f.addOptions(field.options?.length ? field.options : ["—"]);
        f.addToPage(page, at);
        break;
      }
      case "signature": {
        // pdf-lib can read signature fields but not make them: a field and its widget in one dictionary.
        const ctx = pdf.context;
        const ref = ctx.register(
          ctx.obj({
            Type: "Annot",
            Subtype: "Widget",
            FT: "Sig",
            T: PDFHexString.fromText(name),
            Rect: [box.x, box.y, box.x + box.w, box.y + box.h],
            F: 4,
            P: page.ref,
            MK: { BC: [0.55, 0.58, 0.65] },
          } as never),
        );
        page.node.addAnnot(ref);
        form.acroForm.addField(ref);
        break;
      }
    }
  });
  return used;
}
