// Pages turned the other way in the middle of a document (a wide table on a page on its side): the
// blocks on them sit in one "turned" node, which begins and ends a page.

import type { Editor } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { ReplaceAroundStep } from "@tiptap/pm/transform";

/** Shows the cursor once the pages have been laid out again: it has moved to another one. */
const follow = (editor: Editor) => setTimeout(() => !editor.isDestroyed && editor.commands.scrollIntoView(), 250);

/** The turned pages the cursor is on, if it is on some. */
export function turnedAt(editor: Editor): { pos: number; node: PMNode } | null {
  const { $from } = editor.state.selection;
  const node = $from.depth ? $from.node(1) : $from.nodeAfter;
  return node?.type.name === "turned" ? { pos: $from.depth ? $from.before(1) : $from.pos, node } : null;
}

/** Turns the pages of the selected blocks, or turned ones back. Wrapping, so suggesting does not mark it. */
export function turnPages(editor: Editor): void {
  const { state } = editor;
  const { selection: sel, schema } = state;
  const tr = state.tr;
  const at = turnedAt(editor);
  if (at) {
    const end = at.pos + at.node.nodeSize;
    tr.step(new ReplaceAroundStep(at.pos, end, at.pos + 1, end - 1, Slice.empty, 0, true));
    editor.view.dispatch(tr);
    follow(editor);
    return;
  }
  const { doc } = tr;
  let [a, b] = [sel.$from.index(0), Math.max(sel.$from.index(0) + 1, sel.$to.depth ? sel.$to.index(0) + 1 : sel.$to.index(0))];
  // Page breaks beside them would leave an empty page: the turn is a break itself.
  const isBreak = (i: number) => doc.maybeChild(i)?.type.name === "pageBreak";
  const start = (i: number) => {
    let pos = 0;
    for (let k = 0; k < i; k++) pos += doc.child(k).nodeSize;
    return pos;
  };
  while (b - a > 1 && isBreak(a)) a++;
  while (b - a > 1 && isBreak(b - 1)) b--;
  if (isBreak(b)) tr.delete(start(b), start(b + 1));
  // Turned pages among them: what is on them joins the rest.
  for (let i = b - 1; i >= a; i--) {
    const n = doc.child(i);
    if (n.type.name !== "turned") continue;
    const pos = start(i);
    tr.step(new ReplaceAroundStep(pos, pos + n.nodeSize, pos + 1, pos + n.nodeSize - 1, Slice.empty, 0, true));
  }
  const [from, to] = [start(a), tr.mapping.map(start(b), -1)];
  tr.step(new ReplaceAroundStep(from, to, from, to, new Slice(Fragment.from(schema.nodes.turned.create()), 0, 0), 1, true));
  if (isBreak(a - 1)) tr.delete(start(a - 1), from);
  const [x, y] = [tr.mapping.map(sel.from), tr.mapping.map(sel.to)];
  tr.setSelection(sel instanceof NodeSelection ? NodeSelection.create(tr.doc, x) : sel instanceof TextSelection ? TextSelection.create(tr.doc, x, y) : Selection.near(tr.doc.resolve(x), 1));
  editor.view.dispatch(tr);
  follow(editor);
}

/** Goes on after the turned pages: the cursor in the paragraph that follows them, made when there is none. */
export function afterTurned(editor: Editor): void {
  const at = turnedAt(editor);
  if (!at) return;
  const end = at.pos + at.node.nodeSize;
  const tr = editor.state.tr;
  if (!tr.doc.nodeAt(end)?.isTextblock) tr.insert(end, editor.schema.nodes.paragraph.create());
  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)));
  follow(editor);
  editor.view.focus();
}
