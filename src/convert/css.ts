// The little CSS the document writers read from inline styles: colours and lengths.

/** An element's inline style, by property name in lower case. */
export function styleOf(el: Element): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of (el.getAttribute("style") ?? "").split(";")) {
    const i = d.indexOf(":");
    if (i > 0) out[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim();
  }
  return out;
}

/** #rgb, #rrggbb and rgb()/rgba() as "#RRGGBB"; null for anything else (names, variables, see-through). */
export function cssColor(v: string | undefined): string | null {
  if (!v) return null;
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (h) return `#${(h[1].length === 3 ? [...h[1]].map((c) => c + c).join("") : h[1]).toUpperCase()}`;
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(v.trim());
  if (!m || (m[4] !== undefined && parseFloat(m[4]) === 0)) return null;
  return `#${[m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** A length in points: pt, px, em and rem (of 12 pt), or a bare 0. */
export function cssPt(v: string | undefined): number | null {
  const m = /^(-?[\d.]+)\s*(pt|px|em|rem)?$/i.exec(v?.trim() ?? "");
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  switch (m[2]?.toLowerCase()) {
    case "px":
      return n * 0.75;
    case "em":
    case "rem":
      return n * 12;
    case "pt":
      return n;
    default:
      return n === 0 ? 0 : null;
  }
}
