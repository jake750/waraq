import { hexOf, type Mark } from "./marks";

/**
 * What each colour means to the reader ("#f5d90a" → "Dialogue", "#e5484d" → "Typo"): a scriptwriter
 * highlights each character's lines in a colour, an editor keeps one colour for mistakes. Kept on
 * this device, shown in the marks list, its filter, the summary and the exports, and written as the
 * comment's subject (/Subj) so other PDF apps show it too.
 */
export type ColorNames = Record<string, string>;
const KEY = "waraq.colorNames";

export function loadColorNames(): ColorNames {
  try {
    const o: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!o || typeof o !== "object") return {};
    return Object.fromEntries(Object.entries(o).filter(([k, v]) => /^#[0-9a-f]{6}$/.test(k) && typeof v === "string" && v.trim()));
  } catch {
    return {};
  }
}

export function saveColorNames(n: ColorNames) {
  try {
    localStorage.setItem(KEY, JSON.stringify(n));
  } catch {
    // Private mode or a full disk: the names last for this visit.
  }
}

/** `names` with `hex` named `name` (an empty name forgets it). */
export function nameColor(names: ColorNames, hex: string, name: string): ColorNames {
  const out = { ...names };
  if (name.trim()) out[hex] = name.trim();
  else delete out[hex];
  return out;
}

/** A mark's colour as a key ("#rrggbb"), or null for marks without one (pictures). */
export const colorKeyOf = (m: Mark): string | null => ("color" in m ? hexOf(m.color) : null);

/** What a mark's colour means, or "". */
export const meaningOf = (m: Mark, names: ColorNames): string => {
  const k = colorKeyOf(m);
  return (k && names[k]) || "";
};

/** The colours the marks use, in the order they first appear, with how many marks use each. */
export function colorsIn(marks: Mark[]): [string, number][] {
  const n = new Map<string, number>();
  for (const m of marks) {
    const k = colorKeyOf(m);
    if (k) n.set(k, (n.get(k) ?? 0) + 1);
  }
  return [...n];
}
