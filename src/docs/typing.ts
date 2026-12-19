// What typing does in a document beyond letters: short forms that grow, Arabic quotes, the format
// brush, a new table row from Tab, and the tools that change the words of a selection.

import { Extension, type Editor } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import { moveTableColumn, moveTableRow } from "@tiptap/pm/tables";
import { cssPt } from "../convert/css";
import type { StyleDef } from "../write/styles";
import { arabicQuote, fixText, swapAt, type Swap, type TextFix } from "./docs";

/** A tab where the cursor is: the words after it start at the next stop. */
export function insertTab(editor: Editor): boolean {
  editor.view.dispatch(editor.state.tr.insertText("\t").scrollIntoView());
  return true;
}

export type TypingOpts = { swaps: Swap[]; quotes: boolean };

export const Typing = Extension.create<{ get(): TypingOpts }>({
  name: "typing",
  addOptions: () => ({ get: () => ({ swaps: [], quotes: false }) }),
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive("listItem") || this.editor.isActive("taskItem") || this.editor.isActive("table")) return false;
        if (this.editor.isActive("codeBlock")) return this.editor.commands.insertContent("  ");
        // At the start of a plain line, or over several, Tab moves the lines in; among words it is a tab.
        const { $from, $to, empty } = this.editor.state.selection;
        if ($from.parent.isTextblock && $from.sameParent($to) && !(empty && !$from.parentOffset && !$from.parent.attrs.stops)) return insertTab(this.editor);
        return this.editor.commands.indentBlock(1) || true;
      },
      "Shift-Tab": () => {
        if (this.editor.isActive("listItem") || this.editor.isActive("taskItem") || this.editor.isActive("table")) return false;
        return this.editor.commands.indentBlock(-1) || true;
      },
      "Mod-Enter": () => this.editor.commands.insertPageBreak(),
    };
  },
  addProseMirrorPlugins() {
    const { options } = this;
    return [
      new Plugin({
        props: {
          handleTextInput(view, from, to, text) {
            const { state } = view;
            const $from = state.doc.resolve(from);
            if (view.composing || $from.parent.type.name === "codeBlock" || state.storedMarks?.some((m) => m.type.name === "code")) return false;
            const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 40), $from.parentOffset, undefined, "\ufffc");
            const { swaps, quotes } = options.get();
            if (quotes && text === '"') {
              // Only inside Arabic: English keeps its own quotes.
              const line = $from.parent.textContent;
              if (!/[\u0600-\u06ff]/.test(line)) return false;
              view.dispatch(state.tr.insertText(arabicQuote(before), from, to));
              return true;
            }
            if (!/^[\s،,.!؟?؛;:)]$/.test(text)) return false;
            const s = swapAt(before, swaps);
            // "..." must not change while a fourth dot is being typed.
            if (!s || (text === "." && s.from.endsWith("."))) return false;
            const tr = state.tr.insertText(s.to + text, from - s.from.length, to);
            view.dispatch(tr);
            return true;
          },
        },
      }),
    ];
  },
});

/** Runs a text tool over the selection, or over everything when nothing is selected. Returns how many places changed. */
export function runFix(editor: Editor, fix: TextFix): number {
  const { state } = editor;
  const all = state.selection.empty;
  const [from, to] = all ? [0, state.doc.content.size] : [state.selection.from, state.selection.to];
  const changes: { from: number; to: number; text: string; marks: readonly Mark[] }[] = [];
  state.doc.nodesBetween(from, to, (n, pos) => {
    if (!n.isText || !n.text) return;
    const [a, b] = [Math.max(from, pos), Math.min(to, pos + n.nodeSize)];
    const old = n.text.slice(a - pos, b - pos);
    const next = fixText(old, fix);
    if (next !== old) changes.push({ from: a, to: b, text: next, marks: n.marks });
  });
  const tr = state.tr;
  // From the end, so the places still to change don't move.
  for (const c of changes.reverse()) {
    if (c.text) tr.replaceWith(c.from, c.to, state.schema.text(c.text, c.marks));
    else tr.delete(c.from, c.to);
  }
  if (changes.length) {
    if (!all) tr.setSelection(TextSelection.between(tr.doc.resolve(from), tr.doc.resolve(tr.mapping.map(to))));
    editor.view.dispatch(tr);
  }
  return changes.length;
}

/** The look of the text at the cursor, to be painted elsewhere. */
export type Brush = { marks: readonly Mark[]; block: Record<string, unknown> | null };
export function takeBrush(editor: Editor): Brush {
  const { $from, from, to, empty } = editor.state.selection;
  let marks: readonly Mark[] = $from.marks();
  if (!empty)
    editor.state.doc.nodesBetween(from, to, (n) => {
      if (n.isText && marks === $from.marks()) marks = n.marks;
    });
  const p = $from.parent;
  return { marks: marks.filter((m) => m.type.name !== "link" && m.type.name !== "comment"), block: p.type.name === "paragraph" || p.type.name === "heading" ? { type: p.type.name, ...p.attrs } : null };
}
export function paintBrush(editor: Editor, b: Brush): void {
  const { state } = editor;
  const { from, to, empty, $from } = state.selection;
  const [a, z] = empty ? [$from.start(), $from.end()] : [from, to];
  const tr = state.tr;
  for (const m of Object.values(state.schema.marks)) if (m.name !== "link" && m.name !== "comment") tr.removeMark(a, z, m);
  for (const m of b.marks) tr.addMark(a, z, m);
  if (b.block) {
    const { type, dir: _dir, ...attrs } = b.block as { type: string; dir?: unknown } & Record<string, unknown>;
    state.doc.nodesBetween(a, z, (n, pos) => {
      if (n.type.name === "paragraph" || n.type.name === "heading") tr.setNodeMarkup(pos, state.schema.nodes[type], { ...n.attrs, ...attrs, dir: n.attrs.dir });
    });
  }
  editor.view.dispatch(tr);
}

/** How the text at the cursor looks, as a style of the document; what it says nothing of stays as `now` has it. */
export function readStyle(editor: Editor, now: StyleDef = {}): StyleDef {
  const { $from, empty, from, to } = editor.state.selection;
  const p = $from.parent.attrs;
  let marks = $from.marks();
  if (!empty)
    editor.state.doc.nodesBetween(from, to, (n) => {
      if (n.isText && marks === $from.marks()) marks = n.marks;
    });
  const text = marks.find((m) => m.type.name === "textStyle")?.attrs ?? {};
  const has = (name: string) => marks.some((m) => m.type.name === name);
  const size = cssPt(text.fontSize);
  return {
    ...now,
    ...(text.fontFamily ? { font: String(text.fontFamily).replace(/["']/g, "").split(",")[0].trim() } : {}),
    ...(size ? { sizePt: size } : {}),
    ...(text.color ? { color: String(text.color) } : {}),
    ...(has("bold") ? { bold: true } : {}),
    ...(has("italic") ? { italic: true } : {}),
    ...(p.textAlign ? { align: p.textAlign } : {}),
    ...(p.spaceBefore !== null && p.spaceBefore !== undefined ? { before: p.spaceBefore } : {}),
    ...(p.spaceAfter !== null && p.spaceAfter !== undefined ? { after: p.spaceAfter } : {}),
    ...(p.lineHeight ? { lineHeight: p.lineHeight } : {}),
  };
}

/** Sorts a table's rows (the heading row stays) by the column the cursor is in. */
export function sortTable(editor: Editor, down: boolean): boolean {
  const { $from } = editor.state.selection;
  let d = $from.depth;
  while (d > 0 && $from.node(d).type.name !== "table") d--;
  if (!d) return false;
  const table = $from.node(d);
  const col = $from.index(d + 1);
  const rows: import("@tiptap/pm/model").Node[] = [];
  let merged = false;
  table.forEach((r) => {
    rows.push(r);
    r.forEach((c) => (merged ||= c.attrs.colspan > 1 || c.attrs.rowspan > 1));
  });
  if (merged) return false;
  const head = rows[0].firstChild?.type.name === "tableHeader" ? rows.splice(0, 1) : [];
  const text = (r: (typeof rows)[number]) => fixText(r.maybeChild(col)?.textContent.trim() ?? "", "toArabic");
  const num = (s: string) => (/^-?[\d.,٬٫]+\s*%?$/.test(s) ? parseFloat(s.replace(/[,٬]/g, "").replace("٫", ".")) : NaN);
  rows.sort((a, b) => {
    const [x, y] = [text(a), text(b)];
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    const [i, j] = [num(x), num(y)];
    const c = Number.isNaN(i) || Number.isNaN(j) ? x.localeCompare(y, "ar", { numeric: true }) : i - j;
    return down ? -c : c;
  });
  const start = $from.before(d);
  editor.view.dispatch(editor.state.tr.replaceWith(start, start + table.nodeSize, table.type.create(table.attrs, [...head, ...rows], table.marks)));
  return true;
}

/** Gives every column the same width again. */
export function evenColumns(editor: Editor): void {
  const { $from } = editor.state.selection;
  let d = $from.depth;
  while (d > 0 && $from.node(d).type.name !== "table") d--;
  if (!d) return;
  const tr = editor.state.tr;
  const start = $from.start(d);
  $from.node(d).descendants((n, pos) => {
    if (n.type.name === "tableCell" || n.type.name === "tableHeader") {
      tr.setNodeMarkup(start + pos, undefined, { ...n.attrs, colwidth: null });
      return false;
    }
  });
  editor.view.dispatch(tr);
}

/** The table the cursor is in. */
export function tableAt(editor: Editor): { pos: number; node: PMNode; row: number; col: number } | null {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "table") return { pos: $from.before(d), node: $from.node(d), row: $from.index(d), col: $from.index(d + 1) };
  return null;
}
/** Gives cells (or, with `rows`, rows) these attributes: the selected ones, or all of the table's. */
export function setCells(editor: Editor, attrs: Record<string, unknown>, all: boolean, rows = false): void {
  const at = tableAt(editor);
  if (!at) return;
  const { state } = editor;
  const tr = state.tr;
  const is = (n: PMNode) => (rows ? n.type.name === "tableRow" : n.type.name === "tableCell" || n.type.name === "tableHeader");
  const set = (n: PMNode, pos: number) => void (is(n) && tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...attrs }));
  if (all) at.node.descendants((n, off) => set(n, at.pos + 1 + off));
  else for (const r of state.selection.ranges) state.doc.nodesBetween(r.$from.pos, Math.max(r.$to.pos, r.$from.pos + 1), (n, pos) => void (pos > at.pos && set(n, pos)));
  if (tr.docChanged) editor.view.dispatch(tr);
}
/** Moves the row (column) the cursor is in by one place. */
export function moveInTable(editor: Editor, what: "row" | "col", by: 1 | -1): boolean {
  const at = tableAt(editor);
  if (!at) return false;
  const from = what === "row" ? at.row : at.col;
  const to = from + by;
  if (to < 0 || to >= (what === "row" ? at.node.childCount : at.node.firstChild!.childCount)) return false;
  return (what === "row" ? moveTableRow : moveTableColumn)({ from, to })(editor.state, editor.view.dispatch);
}

/** Moves the paragraph (or list item) the cursor is in over the one before or after it. */
export function moveLine(editor: Editor, by: 1 | -1): boolean {
  const { state } = editor;
  const { $from, from, to } = state.selection;
  let d = $from.depth;
  while (d > 1 && $from.node(d - 1).childCount === 1) d--;
  if (d < 1 || /^table/.test($from.node(d - 1).type.name) || /^table/.test($from.node(d).type.name)) return false;
  const parent = $from.node(d - 1);
  const i = $from.index(d - 1);
  if (!parent.maybeChild(i + by)) return false;
  const node = parent.child(i);
  const other = parent.child(i + by);
  const start = $from.before(d);
  const shift = by * other.nodeSize;
  const a = by > 0 ? start : start - other.nodeSize;
  const tr = state.tr.replaceWith(a, a + node.nodeSize + other.nodeSize, by > 0 ? [other, node] : [node, other]);
  const end = a + node.nodeSize + other.nodeSize;
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from + shift, Math.min(end, to + shift))).scrollIntoView());
  return true;
}
