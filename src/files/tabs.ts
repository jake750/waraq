// Open files as tabs: the files opened this session, in the order they were first opened. Only the
// file shown is loaded (pdf.js memory matters on phones), plus on desktop the one shown before it
// (App's `parked`); picking another tab opens it again at the page it was left on, which Recent keeps.

import type { DocRef } from "./docRef";

export type Tab = { key: string; ref: DocRef; name: string };
export const MAX_TABS = 8;

/** The tabs with `tab` in them: an open file keeps its place (and takes a newer name); a new one goes last. */
export function addTab(tabs: Tab[], tab: Tab, active: string | null = null, max = MAX_TABS): Tab[] {
  const at = tabs.findIndex((x) => x.key === tab.key);
  if (at >= 0) return tabs.map((x, i) => (i === at ? tab : x));
  let out = [...tabs, tab];
  // Too many: the oldest one not on screen goes.
  while (out.length > max) {
    const drop = out.findIndex((x) => x.key !== active && x.key !== tab.key);
    out = out.filter((_, i) => i !== drop);
  }
  return out;
}

/** The tabs without `key`, and the one to show next when it was the one shown (its right neighbour, else its left). */
export function closeTab(tabs: Tab[], key: string, active: string | null): { tabs: Tab[]; next: Tab | null } {
  const at = tabs.findIndex((x) => x.key === key);
  if (at < 0) return { tabs, next: null };
  const rest = tabs.filter((_, i) => i !== at);
  if (key !== active) return { tabs: rest, next: null };
  return { tabs: rest, next: rest[at] ?? rest[at - 1] ?? null };
}
