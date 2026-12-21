// The sections this reader uses, so their code is ready before they are opened again.

const KEY = "waraq.sections";

/** The sections opened before, the last one first. */
export function usedSections(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
  } catch {
    return [];
  }
}

export function sectionUsed(name: string): void {
  const old = usedSections();
  if (old[0] === name) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([name, ...old.filter((s) => s !== name)]));
  } catch {
    /* not remembered: its code loads when it is opened, as the first time */
  }
}
