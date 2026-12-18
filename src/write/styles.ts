// A document's own looks for its styles (normal text, title, headings): kept once with the page
// setup, followed by every line of that style while writing, and written onto each in a saved file.

export const STYLE_KEYS = ["body", "title", "subtitle", "caption", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
export type StyleKey = (typeof STYLE_KEYS)[number];
export type StyleDef = { font?: string; sizePt?: number; color?: string; bold?: boolean; italic?: boolean; align?: "left" | "right" | "center" | "justify"; before?: number; after?: number; lineHeight?: number };
export type Styles = Partial<Record<StyleKey, StyleDef>>;

const num = (v: unknown, min: number, max: number) => (typeof v === "number" && v >= min && v <= max ? v : undefined);
/** Stored looks with everything odd left out: they end up in CSS. */
export function cleanStyles(s: unknown): Styles {
  const out: Styles = {};
  if (!s || typeof s !== "object") return out;
  for (const k of STYLE_KEYS) {
    const d = (s as Record<string, StyleDef | undefined>)[k];
    if (!d || typeof d !== "object") continue;
    const def: StyleDef = {
      font: typeof d.font === "string" && /^[\p{L}\p{N} _-]{1,60}$/u.test(d.font) ? d.font : undefined,
      sizePt: num(d.sizePt, 4, 120),
      color: typeof d.color === "string" && /^(#[0-9a-f]{6}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))$/i.test(d.color) ? d.color : undefined,
      bold: typeof d.bold === "boolean" ? d.bold : undefined,
      italic: typeof d.italic === "boolean" ? d.italic : undefined,
      align: ["left", "right", "center", "justify"].includes(d.align!) ? d.align : undefined,
      before: num(d.before, 0, 200),
      after: num(d.after, 0, 200),
      lineHeight: num(d.lineHeight, 0.8, 5),
    };
    const kept = Object.fromEntries(Object.entries(def).filter(([, v]) => v !== undefined));
    if (Object.keys(kept).length) out[k] = kept;
  }
  return out;
}

/** Which lines a style is on. */
export const styleSelector = (k: StyleKey): string => (k === "body" ? "p:not([data-role])" : /^h/.test(k) ? k : `p[data-role="${k}"]`);

export function styleRules(d: StyleDef): [string, string][] {
  const out: [string, string][] = [];
  if (d.font) out.push(["font-family", `"${d.font}", "IBM Plex Sans Arabic", sans-serif`]);
  if (d.sizePt) out.push(["font-size", `${d.sizePt}pt`]);
  if (d.color) out.push(["color", d.color]);
  if (d.bold !== undefined) out.push(["font-weight", d.bold ? "700" : "400"]);
  if (d.italic !== undefined) out.push(["font-style", d.italic ? "italic" : "normal"]);
  if (d.align) out.push(["text-align", d.align]);
  if (d.before !== undefined) out.push(["margin-top", `${d.before}pt`]);
  if (d.after !== undefined) out.push(["margin-bottom", `${d.after}pt`]);
  if (d.lineHeight) out.push(["line-height", String(d.lineHeight)]);
  return out;
}

/** The rules the writing page follows. */
export const stylesCss = (s: Styles, scope: string): string =>
  STYLE_KEYS.filter((k) => s[k])
    .map((k) => `${scope} ${styleSelector(k)} { ${styleRules(s[k]!).map(([p, v]) => `${p}: ${v};`).join(" ")} }`)
    .join("\n");

/** Writes the looks onto the lines themselves; what a line was given by hand stays. */
export function bakeStyles(root: Element, s: Styles): void {
  for (const k of STYLE_KEYS) {
    if (!s[k]) continue;
    for (const el of root.querySelectorAll<HTMLElement>(styleSelector(k))) for (const [p, v] of styleRules(s[k]!)) if (!el.style.getPropertyValue(p)) el.style.setProperty(p, v);
  }
}
