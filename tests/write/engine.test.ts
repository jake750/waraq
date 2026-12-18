// @vitest-environment happy-dom
import { Editor, getSchema } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { afterEach, expect, test } from "vitest";
import { countText, EMPTY, plainOf, richExtensions, validRich, type Rich } from "../../src/write/engine";
import { findIn, findState, replaceAll, replaceOne, setFind } from "../../src/write/find";
import { headingsOf, lineSides, TAG_RE } from "../../src/write/nodes";

let e: Editor;
const make = (content: string | Rich) => (e = new Editor({ element: document.createElement("div"), extensions: richExtensions({ tags: true }), textDirection: "auto", content }));
afterEach(() => e?.destroy());

test("everything the toolbar writes survives being stored and read again", () => {
  const html =
    '<h2 style="text-align: center">عنوان</h2><p data-indent="2" style="line-height: 2; margin-bottom: 6pt">نص <span style="color: #ff0000; font-size: 18pt; letter-spacing: 2pt">أحمر</span> <mark data-color="#fff2a8" style="background-color: #fff2a8">x</mark> H<sub>2</sub>O</p>' +
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>تم</p></li></ul><div data-page-break=""></div><table><tbody><tr><th data-fill="#eeeeee"><p>a</p></th></tr></tbody></table><ol style="list-style-type: lower-alpha"><li><p>one</p></li></ol>';
  make(html);
  const json = e.getJSON();
  expect(validRich(json)).toBe(true);
  const again = new Editor({ element: document.createElement("div"), extensions: richExtensions(), textDirection: "auto", content: json });
  expect(again.getHTML()).toBe(e.getHTML());
  again.destroy();
  const out = e.getHTML();
  for (const s of ["line-height: 2", "letter-spacing: 2pt", "lower-alpha", "data-page-break", 'data-fill="#eeeeee"', 'data-checked="true"', "<sub>", 'data-indent="2"']) expect(out).toContain(s);
});

test("a damaged or foreign text is recognised", () => {
  expect(validRich(EMPTY)).toBe(true);
  expect(validRich({ type: "doc", content: [{ type: "nope" }] })).toBe(false);
  expect(validRich(null)).toBe(false);
});

test("links that could run code are refused", () => {
  make('<p><a href="javascript:alert(1)">x</a> <a href="https://a.b">y</a></p>');
  expect(e.getHTML()).not.toContain("javascript");
  expect(e.getHTML()).toContain("https://a.b");
});

test("indent stops at its limits and changes every selected paragraph", () => {
  make("<p>a</p><p>b</p>");
  e.commands.selectAll();
  expect(e.commands.indentBlock(-1)).toBe(false);
  e.commands.indentBlock(1);
  expect(e.getHTML().match(/data-indent="1"/g)).toHaveLength(2);
});

test("Arabic is found without its hamza and diacritics, and the match covers them", () => {
  const s = "قال الإِمامُ أحمد";
  const [[a, b]] = findIn(s, "الامام", false);
  expect(s.slice(a, b)).toBe("الإِمامُ ".trimEnd());
  expect(findIn("Foo foo", "foo", false)).toHaveLength(2);
  expect(findIn("Foo foo", "foo", true)).toEqual([[4, 7]]);
  expect(findIn("abc", "", false)).toEqual([]);
});

test("find runs over bold words; replace all is one undo step", () => {
  make("<p>كل<strong>مة</strong> هنا وكلمة هناك</p><p>كلمة</p>");
  setFind(e, { query: "كلمة" });
  expect(findState(e).hits).toHaveLength(3);
  replaceOne(e, "لفظ");
  expect(findState(e).hits).toHaveLength(2);
  expect(replaceAll(e, "لفظ")).toBe(2);
  expect(e.getText()).toBe("لفظ هنا ولفظ هناك\n\nلفظ");
  setFind(e, { query: "" });
  e.commands.undo();
  expect(plainOf(e.getJSON())).toContain("كلمة");
});

test("plain text, counts and headings", () => {
  make("<h1>One</h1><p>two  ثلاثةٌ 4</p><ul><li><p>it’s</p></li></ul>");
  expect(plainOf(e.getJSON())).toBe("One\ntwo ثلاثةٌ 4\nit’s");
  expect(countText(plainOf(e.getJSON()))).toMatchObject({ words: 5 });
  expect(headingsOf(e.state.doc).map((h) => h.text)).toEqual(["One"]);
});

test("#tags start a word", () => {
  const tags = (s: string) => [...s.matchAll(TAG_RE)].map((m) => m[2]);
  expect(tags("#عمل ثم #home_2 (#x) a#b C# ##")).toEqual(["عمل", "home_2", "x"]);
});

test("an empty line starts where the line before it did, and a list follows its letters", () => {
  const p = (text?: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
  const li = (text?: string) => ({ type: "listItem", content: [p(text)] });
  const doc = PMNode.fromJSON(getSchema(richExtensions()), { type: "doc", content: [p(), p("Hello"), p(), p("مرحبا"), p("12"), { type: "bulletList", content: [li()] }, { type: "bulletList", content: [li("One"), li()] }] });
  expect(lineSides(doc, "rtl").map((l) => l.dir)).toEqual(["rtl", "ltr", "rtl", "rtl", "rtl", "rtl", "ltr", "ltr", "ltr", "ltr"]);
  expect(lineSides(doc, "ltr")[0].dir).toBe("ltr");
});
