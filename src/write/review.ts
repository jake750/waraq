// Suggested edits: while suggesting, what is typed is marked as added and what is deleted stays,
// struck out, until someone accepts or refuses it. The marks live in the text, so they save, copy
// and undo like any other.

import { Extension, Mark, mergeAttributes, type Editor } from "@tiptap/core";
import type { Mark as PMMark, MarkType, Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import { collector } from "./perBlock";

const side = (name: "insertion" | "deletion", tag: "ins" | "del") =>
  Mark.create({
    name,
    inclusive: false,
    excludes: "",
    addAttributes: () => ({
      id: { default: null, parseHTML: (el) => el.getAttribute("data-edit"), renderHTML: (a) => ({ "data-edit": a.id }) },
      at: { default: 0, parseHTML: (el) => Number(el.getAttribute("data-at")) || 0, renderHTML: (a) => ({ "data-at": a.at }) },
    }),
    parseHTML: () => [{ tag: `${tag}[data-edit]`, priority: 60 }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes({ class: `rt-${tag}` }, HTMLAttributes), 0],
  });
export const Insertion = side("insertion", "ins");
export const Deletion = side("deletion", "del");

const KEY = new PluginKey("suggest");
const newId = () => Math.random().toString(36).slice(2, 10);
const editOf = (n: PMNode | null | undefined, type: MarkType) => n?.marks.find((m) => m.type === type);

/** Rows, cells and the like cannot stay as struck-out words: they change at once. */
const isStructure = (n: PMNode): boolean => {
  let yes = false;
  n.descendants((x) => {
    if (/^table/.test(x.type.name) || (x.isBlock && x.isAtom)) yes = true;
    return !yes;
  });
  return yes || /^table/.test(n.type.name) || (n.isBlock && n.isAtom);
};

/** Turns what these steps did into suggestions; null when there is nothing to turn. */
export function asSuggestions(trs: readonly Transaction[], old: EditorState, state: EditorState, now: number): Transaction | null {
  const { insertion, deletion } = state.schema.marks;
  type Edit = { from: number; to: number; slice: ReturnType<PMNode["slice"]> | null };
  const edits: Edit[] = [];
  let doc = old.doc;
  for (const tr of trs) {
    for (const step of tr.steps) {
      const next = step.apply(doc).doc;
      if (!next) return null;
      if (step instanceof ReplaceStep) {
        const { from, to, slice } = step;
        const gone = to > from ? doc.slice(from, to) : null;
        let keeps = !!gone && gone.content.textBetween(0, gone.content.size, "", "\ufffc").length > 0;
        gone?.content.forEach((n) => void (isStructure(n) && (keeps = false)));
        for (const e of edits) {
          e.from = step.getMap().map(e.from, -1);
          e.to = step.getMap().map(e.to, 1);
        }
        edits.push({ from, to: from + slice.size, slice: keeps ? gone : null });
      } else
        for (const e of edits) {
          e.from = step.getMap().map(e.from, -1);
          e.to = step.getMap().map(e.to, 1);
        }
      doc = next;
    }
  }
  if (!edits.length) return null;
  const tr = state.tr;
  const caret = state.selection.empty ? state.selection.from : null;
  let cursor: number | null = null;
  for (const e of edits) {
    const [from, to] = [tr.mapping.map(e.from, -1), tr.mapping.map(e.to, 1)];
    // Edits that touch belong to one suggestion: a word typed letter by letter, a word typed over another.
    const $a = tr.doc.resolve(from);
    const $b = tr.doc.resolve(to);
    const near = [$a.nodeBefore, $b.nodeAfter].map((n) => editOf(n, insertion) ?? editOf(n, deletion)).find((m) => m && now - m.attrs.at < 120_000);
    const attrs = { id: near?.attrs.id ?? newId(), at: near?.attrs.at ?? now };
    if (to > from) tr.addMark(from, to, insertion.create(attrs)).removeMark(from, to, deletion);
    if (!e.slice) continue;
    const before = tr.steps.length;
    tr.replace(from, from, e.slice);
    if (tr.steps.length === before) continue;
    const size = tr.mapping.maps[tr.mapping.maps.length - 1].map(from, 1) - from;
    // What was only suggested and is deleted again goes for good.
    const drop: [number, number][] = [];
    tr.doc.nodesBetween(from, from + size, (n, pos) => {
      if (!n.isInline) return;
      const [a, b] = [Math.max(from, pos), Math.min(from + size, pos + n.nodeSize)];
      if (editOf(n, insertion)) drop.push([a, b]);
      else if (!editOf(n, deletion)) tr.addMark(a, b, deletion.create(attrs));
    });
    let left = size;
    for (const [a, b] of drop.reverse()) {
      tr.delete(a, b);
      left -= b - a;
    }
    // Backspace leaves the cursor before what it struck out, Delete after it, typing after what was typed.
    if (caret !== null && e === edits[edits.length - 1]) {
      const forward = old.selection.empty && old.selection.from === e.from && to === from;
      cursor = to > from ? from + left + (to - from) : forward ? from + left : from;
    }
  }
  if (cursor !== null) tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(cursor, tr.doc.content.size)), -1));
  return tr.steps.length ? tr.setMeta(KEY, true).removeStoredMark(insertion).removeStoredMark(deletion) : null;
}

export const Suggesting = Extension.create<object, { on: boolean }>({
  name: "suggesting",
  addStorage: () => ({ on: false }),
  addProseMirrorPlugins() {
    const { storage } = this;
    return [
      new Plugin({
        key: KEY,
        appendTransaction(trs, old, state) {
          if (!storage.on || !trs.some((t) => t.docChanged)) return null;
          if (trs.some((t) => t.getMeta(KEY) || t.getMeta("history$") || t.getMeta("preventUpdate") !== undefined || t.getMeta("addToHistory") === false)) return null;
          return asSuggestions(trs, old, state, Date.now());
        },
      }),
    ];
  },
});
export const setSuggesting = (e: Editor, on: boolean) => {
  const s = (e.storage as unknown as Record<string, { on: boolean }>).suggesting;
  if (s) s.on = on;
};

export type Suggestion = { id: string; at: number; pos: number; added: string; removed: string };
/** The suggestions in the text, in reading order. */
export function suggestionsOf(doc: PMNode): Suggestion[] {
  const all = new Map<string, Suggestion>();
  for (const p of editsIn(doc)) {
    const s = all.get(p.id) ?? { id: p.id, at: p.at, pos: p.pos, added: "", removed: "" };
    s[p.kind] += p.text;
    all.set(p.id, s);
  }
  return [...all.values()];
}
const editsIn = collector<{ id: string; at: number; pos: number; kind: "added" | "removed"; text: string }>((n, pos, add) => {
  if (!n.isInline) return;
  for (const m of n.marks) if (m.type.name === "insertion" || m.type.name === "deletion") add({ id: m.attrs.id, at: m.attrs.at, pos, kind: m.type.name === "insertion" ? "added" : "removed", text: n.text ?? "▨" });
});

/** Takes suggestions into the text, or puts it back as it was. `id` null: all of them. */
export function settle(editor: Editor, id: string | null, accept: boolean): void {
  const { state } = editor;
  const tr = state.tr;
  const { insertion, deletion } = state.schema.marks;
  const [stay, go] = accept ? [insertion, deletion] : [deletion, insertion];
  const ranges: { from: number; to: number; mark: PMMark }[] = [];
  state.doc.descendants((n, pos) => {
    if (n.isInline) for (const m of n.marks) if ((m.type === stay || m.type === go) && (id === null || m.attrs.id === id)) ranges.push({ from: pos, to: pos + n.nodeSize, mark: m });
  });
  for (const r of ranges.reverse())
    if (r.mark.type === go) {
      tr.delete(r.from, r.to);
      const $at = tr.doc.resolve(r.from);
      if ($at.parent.isTextblock && !$at.parent.content.size && $at.depth === 1 && tr.doc.childCount > 1) tr.delete($at.before(), $at.after());
    } else tr.removeMark(r.from, r.to, r.mark);
  if (tr.docChanged) editor.view.dispatch(tr.setMeta(KEY, true));
}

/** The HTML with every suggestion taken in (what a file that cannot hold them gets). */
export function settledHtml(root: Element): void {
  root.querySelectorAll("del[data-edit]").forEach((e) => {
    const line = e.closest("p,h1,h2,h3,h4,h5,h6");
    e.remove();
    // A line that was struck out whole goes with its words.
    if (line && !line.childNodes.length && !(line.parentElement?.matches("li,td,th") && line.parentElement.children.length === 1)) line.remove();
  });
  root.querySelectorAll("ins[data-edit]").forEach((e) => e.replaceWith(...e.childNodes));
}
