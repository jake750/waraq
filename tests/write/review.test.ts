// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { afterEach, expect, test } from "vitest";
import { plainOf, richExtensions, validRich } from "../../src/write/engine";
import { exportBody } from "../../src/write/export";
import { setSuggesting, settle, Suggesting, suggestionsOf } from "../../src/write/review";
import { atQuery } from "../../src/docs/AtMenu";

let e: Editor;
const open = (html: string) => {
  e = new Editor({ extensions: [...richExtensions(), Suggesting], content: html });
  setSuggesting(e, true);
  return e;
};
afterEach(() => e?.destroy());
const said = () => suggestionsOf(e.state.doc).map((s) => [s.added, s.removed]);

test("typing while suggesting is marked as added, deleting as removed", () => {
  open("<p>one two</p>");
  e.chain().setTextSelection(4).insertContent(" big").run();
  expect(said()).toEqual([[" big", ""]]);
  e.commands.deleteRange({ from: 9, to: 12 });
  expect(e.getText()).toBe("one big two");
  expect(plainOf(e.getJSON())).toBe("one big");
  expect(validRich(e.getJSON())).toBe(true);
});
test("letters typed one after another are one suggestion; taken back, they are gone", () => {
  open("<p>ab</p>");
  for (const [i, ch] of [..."xyz"].entries()) e.view.dispatch(e.state.tr.insertText(ch, 2 + i));
  expect(said()).toEqual([["xyz", ""]]);
  e.commands.deleteRange({ from: 2, to: 5 });
  expect(e.getText()).toBe("ab");
  expect(said()).toEqual([]);
});
test("a word typed over another replaces it once accepted, and comes back when refused", () => {
  for (const [accept, text] of [[true, "new world"], [false, "old world"]] as const) {
    open("<p>old world</p>");
    e.view.dispatch(e.state.tr.insertText("new", 1, 4));
    expect(said()).toEqual([["new", "old"]]);
    settle(e, null, accept);
    expect(e.getText()).toBe(text);
    expect(said()).toEqual([]);
    e.destroy();
  }
});
test("undo takes a suggestion back and suggests nothing itself", () => {
  open("<p>abc</p>");
  e.commands.deleteRange({ from: 1, to: 3 });
  e.commands.undo();
  expect(e.getText()).toBe("abc");
  expect(said()).toEqual([]);
});
test("a saved file takes suggestions in; Word keeps them", () => {
  open("<p>old world</p><p>gone</p>");
  e.view.dispatch(e.state.tr.insertText("new", 1, 4));
  const at = e.state.doc.child(0).nodeSize + 1;
  e.commands.deleteRange({ from: at, to: at + 4 });
  expect(exportBody(e.getHTML(), "html")).toMatch(/^<p[^>]*>new world<\/p>$/);
  expect(exportBody(e.getHTML(), "docx")).toMatch(/<del[^>]*>old<\/del>/);
});
test("an @ opens its menu only where a word starts", () => {
  expect(atQuery("hello @da")).toBe("da");
  expect(atQuery("@")).toBe("");
  expect(atQuery("me@mail")).toBeNull();
  expect(atQuery("@one two three")).toBeNull();
  expect(atQuery("@خطة مشروع")).toBe("خطة مشروع");
});
