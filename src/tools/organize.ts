// Page-grid edits (pure). Items carry a stable key so selection survives reordering.
import type { PageSpec } from "./pages";

export type Item = { key: string; spec: PageSpec };

/** Moves the selected pages one step earlier (-1) or later (+1), keeping them together. */
export function moveSel(items: Item[], sel: Set<string>, dir: -1 | 1): Item[] {
  const out = [...items];
  const order = dir < 0 ? out.map((_, i) => i) : out.map((_, i) => out.length - 1 - i);
  for (const i of order) {
    const j = i + dir;
    if (!sel.has(out[i].key) || j < 0 || j >= out.length || sel.has(out[j].key)) continue;
    [out[i], out[j]] = [out[j], out[i]];
  }
  // A selected block already at the edge stays put (the swap above skips blocked items).
  return out;
}

export function rotateSel(items: Item[], sel: Set<string>, deg: number): Item[] {
  return items.map((it) =>
    sel.has(it.key) && "src" in it.spec ? { ...it, spec: { ...it.spec, rotate: (((it.spec.rotate + deg) % 360) + 360) % 360 } } : it,
  );
}

export const deleteSel = (items: Item[], sel: Set<string>): Item[] => items.filter((it) => !sel.has(it.key));

/** Inserts after the last selected page; with nothing selected, at the end. */
export function insertAfter(items: Item[], sel: Set<string>, add: Item[]): Item[] {
  let at = items.length;
  items.forEach((it, i) => {
    if (sel.has(it.key)) at = i + 1;
  });
  return [...items.slice(0, at), ...add, ...items.slice(at)];
}

/** Copies of the selected pages, each placed right after its original. `key` makes the copies' keys. */
export function duplicateSel(items: Item[], sel: Set<string>, key: () => string): Item[] {
  return items.flatMap((it) => (sel.has(it.key) ? [it, { key: key(), spec: it.spec }] : [it]));
}

/** The selected pages in reverse order, in the places they hold; with nothing selected, all pages. */
export function reverseSel(items: Item[], sel: Set<string>): Item[] {
  const at = items.map((it, i) => (sel.size === 0 || sel.has(it.key) ? i : -1)).filter((i) => i >= 0);
  const out = [...items];
  at.forEach((pos, k) => (out[pos] = items[at[at.length - 1 - k]]));
  return out;
}

/** Keys of the odd or even pages (by place in the list, counted from 1), or of a list of 0-based places. */
export function pickPages(items: Item[], which: "odd" | "even" | number[]): Set<string> {
  if (Array.isArray(which)) return new Set(which.filter((i) => i >= 0 && i < items.length).map((i) => items[i].key));
  return new Set(items.filter((_, i) => (i % 2 === 0) === (which === "odd")).map((it) => it.key));
}

/** Keys from one page to another, both included, in either direction (Shift+click). */
export function rangeKeys(items: Item[], from: string, to: string): string[] {
  const a = items.findIndex((it) => it.key === from);
  const b = items.findIndex((it) => it.key === to);
  if (a < 0 || b < 0) return b >= 0 ? [to] : [];
  return items.slice(Math.min(a, b), Math.max(a, b) + 1).map((it) => it.key);
}
