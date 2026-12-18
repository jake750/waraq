// Undo/redo for the whole editing session: every change pushes the previous mark list.
import { changed, type Mark } from "./marks";

export type History = { past: Mark[][]; present: Mark[]; future: Mark[][] };
export type HistoryAction =
  | { type: "add"; mark: Mark }
  | { type: "update"; id: string; patch: Partial<Mark> }
  | { type: "remove"; id: string }
  /** Several marks gone in one step (the eraser's sweep, a multiple selection). */
  | { type: "removeMany"; ids: string[] }
  /** Several marks added, or changed, in one undoable step (a group duplicated, moved or recoloured). */
  | { type: "addMany"; marks: Mark[] }
  | { type: "updateMany"; patches: { id: string; patch: Partial<Mark> }[]; marks?: Mark[] }
  /** Marks taken off and marks changed, as one step (the eraser cutting strokes). */
  | { type: "erase"; ids: string[]; marks: Mark[] }
  /** Moves a mark to the top (drawn last) or the bottom of its page's stack. */
  | { type: "reorder"; id: string; to: "front" | "back" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset"; marks?: Mark[] };

export const emptyHistory: History = { past: [], present: [], future: [] };

const commit = (h: History, present: Mark[]): History => ({ past: [...h.past, h.present], present, future: [] });

/** Whether `patch` would change `m` (values compared as they are: a new array counts as a change). */
const changes = (m: Mark, patch: Partial<Mark>) => Object.entries(patch).some(([k, v]) => (m as Record<string, unknown>)[k] !== v);

/** `patches` that change an existing mark: a step made only of the rest would leave Undo with nothing to undo. */
function effective(marks: Mark[], patches: { id: string; patch: Partial<Mark> }[]) {
  const byId = new Map(marks.map((m) => [m.id, m]));
  return patches.filter((p) => {
    const m = byId.get(p.id);
    return m !== undefined && changes(m, p.patch);
  });
}

export function historyReduce(h: History, a: HistoryAction): History {
  switch (a.type) {
    case "add":
      return commit(h, [...h.present, a.mark]);
    case "update":
      if (!effective(h.present, [a]).length) return h;
      return commit(
        h,
        h.present.map((m) => (m.id === a.id ? changed(m, a.patch) : m)),
      );
    case "remove":
      return h.present.some((m) => m.id === a.id) ? commit(h, h.present.filter((m) => m.id !== a.id)) : h;
    case "addMany":
      return a.marks.length ? commit(h, [...h.present, ...a.marks]) : h;
    case "updateMany": {
      // `marks`: new ones added in the same step (find and replace).
      const patches = effective(h.present, a.patches);
      if (!patches.length && !a.marks?.length) return h;
      const by = new Map(patches.map((p) => [p.id, p.patch]));
      return commit(h, [...h.present.map((m) => (by.has(m.id) ? changed(m, by.get(m.id)!) : m)), ...(a.marks ?? [])]);
    }
    case "removeMany": {
      const next = h.present.filter((m) => !a.ids.includes(m.id));
      return next.length === h.present.length ? h : commit(h, next);
    }
    case "erase": {
      if (!a.ids.length && !a.marks.length) return h;
      const by = new Map(a.marks.map((m) => [m.id, m]));
      return commit(h, h.present.filter((m) => !a.ids.includes(m.id)).map((m) => by.get(m.id) ?? m));
    }
    case "reorder": {
      const m = h.present.find((x) => x.id === a.id);
      if (!m) return h;
      const rest = h.present.filter((x) => x.id !== a.id);
      // An image already under every mark of its page goes one step further back: under the
      // page's own words. Bringing it forward lifts it out from under them first.
      const bottom = h.present.find((x) => x.page === m.page) === m;
      if (m.kind === "image" && a.to === "back" && bottom && !m.behind) return commit(h, h.present.map((x) => (x === m ? { ...m, behind: true } : x)));
      if (m.kind === "image" && a.to === "front" && m.behind) return commit(h, h.present.map((x) => (x === m ? { ...m, behind: false } : x)));
      const next = a.to === "front" ? [...rest, m] : [m, ...rest];
      return next.every((x, i) => x === h.present[i]) ? h : commit(h, next);
    }
    case "undo":
      return h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h;
    case "redo":
      return h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;
    case "reset":
      return { past: [], present: a.marks ?? [], future: [] };
  }
}
