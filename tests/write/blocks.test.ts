// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { afterEach, expect, test } from "vitest";
import { isEmptyNote } from "../../src/notes/notes";
import { readStyle } from "../../src/docs/typing";
import { bookmarksOf, dragPct, footnotesOf, stepAt } from "../../src/write/blocks";
import { plainOf, richExtensions, validRich } from "../../src/write/engine";
import { lineLang } from "../../src/write/nodes";
import { cleanStyles, stylesCss } from "../../src/write/styles";

let editor: Editor;
const open = (content: string) => (editor = new Editor({ extensions: richExtensions(), content, textDirection: "auto" }));
afterEach(() => editor?.destroy());
const enter = () => editor.view.someProp("handleKeyDown", (f) => f(editor.view, new KeyboardEvent("keydown", { key: "Enter" })));

test("every new part survives being saved as HTML and read again", () => {
  const e = open("<p>x</p>");
  e.chain().focus("end").insertFootnote("note & more").insertEquation("a^2").insertBookmark("هنا").insertStatus("done", "تم").run();
  e.commands.insertAttachment({ src: "data:text/plain;base64,QQ==", name: "a.txt", size: 1 });
  e.commands.insertTimeline([{ date: "2026", text: "x" }]);
  const before = e.getJSON();
  expect(validRich(before)).toBe(true);
  const html = e.getHTML();
  e.commands.setContent(html);
  // HTML drops the space at a line's end.
  expect(e.getHTML()).toBe(html.replace("</span> </p>", "</span></p>"));
  expect(footnotesOf(e.state.doc).map((n) => n.text)).toEqual(["note & more"]);
  expect(bookmarksOf(e.state.doc).map((b) => b.name)).toEqual(["هنا"]);
  expect(plainOf(before)).toContain("a²");
  expect(plainOf(before)).toContain("تم");
});

test("a note with only a file in it is kept", () => {
  const e = open("");
  e.commands.insertAttachment({ src: "data:text/plain;base64,QQ==", name: "a.txt", size: 1 });
  expect(isEmptyNote("", e.getJSON())).toBe(false);
});

test("the notes are listed under the text in order", () => {
  const e = open('<p>a<sup data-footnote="one"></sup>b<sup data-footnote="two"></sup></p>');
  expect([...e.view.dom.querySelectorAll(".rt-notes li")].map((l) => l.textContent)).toEqual(["one", "two"]);
});

test("Enter on a step's empty last line starts the next step, and on an empty step ends the timeline", () => {
  const e = open('<div data-timeline=""><div data-step=""><p>2026</p><p></p></div></div><p>after</p>');
  e.commands.setTextSelection(9);
  expect(stepAt(e)?.only).toBe(true);
  enter();
  expect(e.view.dom.querySelectorAll("[data-step]")).toHaveLength(2);
  expect(stepAt(e)?.node.textContent).toBe("");
  e.commands.insertContent("2027");
  expect(e.view.dom.querySelectorAll("[data-step]")[1].textContent).toBe("2027");
  e.commands.addStep();
  e.commands.setTextSelection(e.state.selection.from + 2);
  enter();
  expect(e.view.dom.querySelectorAll("[data-step]")).toHaveLength(2);
  expect(stepAt(e)).toBeNull();
  e.commands.setTextSelection(4);
  e.commands.removeStep();
  e.commands.setTextSelection(4);
  e.commands.removeStep();
  expect(e.view.dom.querySelector("[data-timeline]")).toBeNull();
  expect(e.state.doc.textContent).toBe("after");
});

test("the line after a title or a caption is normal text", () => {
  const e = open('<p data-role="caption">under</p>');
  e.commands.focus("end");
  e.commands.splitBlock();
  expect(e.state.doc.child(0).attrs.role).toBe("caption");
  expect(e.state.doc.child(1).attrs.role).toBeNull();
});

test("a picture's dragged width catches at the quarters and stays on the page", () => {
  expect([dragPct(51), dragPct(37.4), dragPct(-5), dragPct(300)]).toEqual([50, 37, 10, 100]);
  const e = open('<img src="data:image/png;base64,AAAA" data-pct="30" data-place="center"><p>x</p>');
  expect(e.view.dom.querySelector<HTMLElement>(".rt-pic")!.dataset.place).toBe("center");
  expect(e.view.dom.querySelectorAll(".rt-size")).toHaveLength(2);
  e.view.dispatch(e.state.tr.setSelection(NodeSelection.create(e.state.doc, 0)));
  e.commands.updateAttributes("image", { pct: 80 });
  expect(e.view.dom.querySelectorAll(".rt-pic")).toHaveLength(1);
  expect(e.getHTML()).toContain('data-pct="80"');
});

test("each line says its language, for the spelling check", () => {
  expect(lineLang("مرحبا Word")).toBe("ar");
  expect(lineLang("The quick fox")).toBe("en");
  expect(lineLang("Le chat est dans la maison")).toBe("fr");
  expect(lineLang("12 + 4")).toBeNull();
  const e = open("<p>مرحبا</p><p>hello</p><pre><code>let x</code></pre>");
  expect([...e.view.dom.children].slice(0, 3).map((c) => [c.getAttribute("lang"), c.getAttribute("spellcheck")])).toEqual([["ar", null], ["en", null], [null, "false"]]);
});

test("a style read from the text, and only safe values kept in the stored ones", () => {
  const e = open('<h1 style="text-align: center"><strong><span style="color: #ff0000; font-size: 24pt">عنوان</span></strong></h1>');
  e.commands.setTextSelection({ from: 1, to: 4 });
  const s = readStyle(e, { italic: true });
  expect(s).toMatchObject({ sizePt: 24, bold: true, italic: true, align: "center" });
  expect(cleanStyles({ h1: s }).h1).toMatchObject({ sizePt: 24, bold: true });
  expect(cleanStyles({ h1: { color: "red;} body{", font: 'a"}', sizePt: 9999 }, zz: { bold: true } })).toEqual({});
  expect(stylesCss({ caption: { bold: true } }, ".x")).toBe('.x p[data-role="caption"] { font-weight: 700; }');
});
