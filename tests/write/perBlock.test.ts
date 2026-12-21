// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { afterEach, expect, test } from "vitest";
import { bookmarksOf, footnotesOf } from "../../src/write/blocks";
import { countText, liveText, plainOf, richExtensions, type Rich } from "../../src/write/engine";
import { commentsIn, headingsOf } from "../../src/write/nodes";
import { changedBlocks } from "../../src/write/perBlock";
import { suggestionsOf } from "../../src/write/review";

let e: Editor;
afterEach(() => e?.destroy());

const p = (text = "", marks?: Rich["marks"]): Rich => ({ type: "paragraph", content: text ? [{ type: "text", text, ...(marks ? { marks } : {}) }] : [] });
const li = (...content: Rich[]): Rich => ({ type: "listItem", content });
const BLOCKS: Rich[] = [
  p("مرحبا #وسم بالعالم"),
  p("Hello #tag world, it’s 12"),
  p(),
  p("12 34"),
  p("  spaces at the ends  "),
  { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "عنوان" }] },
  { type: "heading", attrs: { level: 3 } },
  { type: "bulletList", content: [li(p("one")), li(p(), { type: "bulletList", content: [li(p("داخل"))] })] },
  { type: "codeBlock", content: [{ type: "text", text: "a\n\n\n\n#b" }] },
  { type: "horizontalRule" },
  p("قيل", [{ type: "comment", attrs: { id: "c1" } }]),
  p("added", [{ type: "insertion", attrs: { id: "s1", at: 5 } }]),
  p("taken", [{ type: "deletion", attrs: { id: "s1", at: 5 } }]),
  { type: "paragraph", content: [{ type: "text", text: "x" }, { type: "footnote", attrs: { text: "note" } }, { type: "bookmark", attrs: { name: "here" } }, { type: "hardBreak" }, { type: "text", text: "y" }] },
];

const drawn = (state: EditorState, name: string) => {
  const plugin = state.plugins.find((x) => (x as unknown as { key: string }).key.startsWith(`${name}$`))!;
  const got = plugin.getState(state) as DecorationSet | { set: DecorationSet };
  const set = "find" in got ? got : got.set;
  return set.find().map((d) => [d.from, d.to, JSON.stringify((d as unknown as { type: { attrs: unknown } }).type.attrs)].join()).sort();
};

/** Everything kept per block says what reading the whole text afresh says. */
function agrees() {
  const { doc, plugins } = e.state;
  // Rebuilt from its JSON, so nothing remembered about the blocks can be used.
  const fresh = EditorState.create({ doc: e.schema.nodeFromJSON(doc.toJSON()), plugins });
  for (const name of ["lineSides", "lineLangs", "hashtags"]) expect(drawn(e.state, name)).toEqual(drawn(fresh, name));
  const text = plainOf(e.getJSON());
  expect(liveText(doc)).toEqual({ text, counts: countText(text) });
  for (const f of [headingsOf, footnotesOf, bookmarksOf, commentsIn, suggestionsOf]) expect(f(doc)).toEqual(f(fresh.doc));
}

test("what is kept per block stays right through any run of edits", () => {
  e = new Editor({ extensions: richExtensions({ tags: true }), content: { type: "doc", content: BLOCKS } });
  agrees();
  let seed = 11;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 250; i++) {
    const { state } = e;
    const at = rnd(state.doc.content.size);
    const to = Math.min(state.doc.content.size, at + rnd(30));
    const block = e.schema.nodeFromJSON(BLOCKS[rnd(BLOCKS.length)]);
    const starts: number[] = [];
    state.doc.forEach((_, off) => void starts.push(off));
    const start = starts[rnd(starts.length)];
    const tr = state.tr;
    try {
      if (i % 5 === 0) tr.insert(start, block);
      else if (i % 5 === 1) tr.insertText(["م", "a", " ", "#x", "7"][rnd(5)], at);
      else if (i % 5 === 2) tr.delete(at, to);
      else if (i % 5 === 3) tr.replaceWith(start, start + state.doc.nodeAt(start)!.nodeSize, block);
      else tr.split(at);
    } catch {
      continue; // not a place this edit can happen
    }
    e.view.dispatch(tr);
    agrees();
  }
  e.commands.undo();
  agrees();
  e.commands.setContent({ type: "doc", content: [p(), p("only"), p()] });
  agrees();
});

test("the changed blocks are the ones between the shared start and end", () => {
  e = new Editor({ extensions: richExtensions(), content: { type: "doc", content: [p("a"), p("b"), p("c")] } });
  const before = e.state.doc;
  e.view.dispatch(e.state.tr.insertText("!", 5));
  expect(changedBlocks(before, e.state.doc)).toEqual({ from: 1, endA: 2, endB: 2 });
  expect(changedBlocks(before, before)).toEqual({ from: 3, endA: 3, endB: 3 });
});
