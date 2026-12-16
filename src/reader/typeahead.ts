import { foldText } from "../text/fold";

/**
 * The row a typed letter jumps to: the next one after `from` whose label starts with it (ignoring
 * case, hamza forms and diacritics), wrapping around; -1 when none does.
 */
export function typeahead(labels: string[], from: number, key: string): number {
  const k = foldText(key);
  if (!k) return -1;
  for (let step = 1; step <= labels.length; step++) {
    const i = (from + step + labels.length) % labels.length;
    if (foldText(labels[i]).startsWith(k)) return i;
  }
  return -1;
}
