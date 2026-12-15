// Form answers to and from XFDF, the XML format PDF apps use to move a form's data between
// copies of the form. Dotted field names (a.b.c) are nested as XFDF expects; reading accepts
// nested or flat names.
import type { Field, FieldValue } from "./forms";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Node = { kids: Map<string, Node>; values?: string[] };

/** The XFDF of the answers (`values` over each field's own value) for the PDF named `pdfName`. */
export function toXfdf(fields: Field[], values: Record<string, FieldValue>, pdfName: string): string {
  const root: Node = { kids: new Map() };
  for (const f of fields) {
    const v = f.name in values ? values[f.name] : f.value;
    const list = Array.isArray(v) ? v : typeof v === "boolean" ? [v ? "Yes" : "Off"] : [v];
    let node = root;
    for (const part of f.name.split(".")) {
      if (!node.kids.has(part)) node.kids.set(part, { kids: new Map() });
      node = node.kids.get(part)!;
    }
    node.values = list;
  }
  const write = (node: Node, pad: string): string =>
    [...node.kids]
      .map(([name, n]) => {
        const inner = (n.values ?? []).map((v) => `${pad}  <value>${esc(v)}</value>\n`).join("") + write(n, pad + "  ");
        return `${pad}<field name="${esc(name)}">\n${inner}${pad}</field>\n`;
      })
      .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">\n  <f href="${esc(pdfName)}"/>\n  <fields>\n${write(root, "    ")}  </fields>\n</xfdf>\n`;
}

/** The answers in an XFDF for this form's fields (others ignored); null when it isn't XFDF. */
export function fromXfdf(xml: string, fields: Field[]): Record<string, FieldValue> | null {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const top = doc.documentElement;
  if (!top || top.localName !== "xfdf") return null;
  const found = new Map<string, string[]>();
  const walk = (el: Element, prefix: string) => {
    for (const child of Array.from(el.children)) {
      if (child.localName === "fields") walk(child, prefix);
      if (child.localName !== "field") continue;
      const name = prefix + (child.getAttribute("name") ?? "");
      const vals = Array.from(child.children).filter((c) => c.localName === "value").map((c) => c.textContent ?? "");
      if (vals.length) found.set(name, vals);
      walk(child, name + ".");
    }
  };
  walk(top, "");
  const out: Record<string, FieldValue> = {};
  for (const f of fields) {
    const v = found.get(f.name);
    if (!v || f.readOnly) continue;
    if (f.kind === "check") out[f.name] = !!v[0] && v[0] !== "Off";
    else if (f.kind === "list") out[f.name] = v.filter((x) => !f.options || f.options.includes(x));
    else if ((f.kind === "dropdown" || f.kind === "radio") && f.options && !f.options.includes(v[0])) continue;
    else out[f.name] = v[0];
  }
  return out;
}
