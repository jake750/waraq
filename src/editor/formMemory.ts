// Quick fill: answers typed into form fields are remembered on this device by the field's name
// ("Full name", "full_name[0]" and "FullName" count as one), offered as suggestions in that field
// in any form, and can fill every empty field at once. Nothing leaves the device.

import type { Field, FieldValue } from "./forms";

/** Remembered answers per field name, newest first. */
export type FormMemory = Record<string, string[]>;
export const MEMORY_KEY = "formMemory";
const PER_FIELD = 5;
const MAX_FIELDS = 200;

/** A field name reduced to its letters, so the same question in different forms matches. */
export function fieldKey(name: string): string {
  // The last part of a dotted name ("form1.page1.Name[0]") is the field's own name.
  const own = name.split(".").pop() ?? name;
  return own
    .normalize("NFKD")
    .replace(/[ً-ٰٟ̀-ͯ]/g, "")
    .replace(/\[\d+\]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}]+/gu, "");
}

/** The memory with the text answers in `values` added (an answer moves to the front). */
export function remember(mem: FormMemory, fields: Field[], values: Record<string, FieldValue>): FormMemory {
  const out: FormMemory = { ...mem };
  for (const f of fields) {
    const v = values[f.name];
    if (f.kind !== "text" || f.readOnly || typeof v !== "string" || !v.trim() || v === f.value) continue;
    const key = fieldKey(f.name);
    if (!key) continue;
    const answer = v.trim();
    out[key] = [answer, ...(out[key] ?? []).filter((x) => x !== answer)].slice(0, PER_FIELD);
    // Most recently used fields last in key order: drop the oldest when there are too many.
    const keep = out[key];
    delete out[key];
    out[key] = keep;
  }
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_FIELDS))) delete out[k];
  return out;
}

/** What to suggest for a field. */
export const suggestionsFor = (mem: FormMemory, name: string): string[] => mem[fieldKey(name)] ?? [];

/** The newest remembered answer for every empty, editable text field that has one. */
export function quickFill(mem: FormMemory, fields: Field[], values: Record<string, FieldValue>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (f.kind !== "text" || f.readOnly) continue;
    const v = f.name in values ? values[f.name] : f.value;
    if (typeof v === "string" && v.trim()) continue;
    const [first] = suggestionsFor(mem, f.name);
    if (first) out[f.name] = f.maxLength ? first.slice(0, f.maxLength) : first;
  }
  return out;
}
