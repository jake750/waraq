// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { expect, test } from "vitest";
import { cleanSources, entry, inText, sortSources, type Source } from "../../src/docs/cite";
import { compareDocs } from "../../src/docs/compare";
import { stackCards } from "../../src/docs/stack";
import { BUILDING_BLOCKS, buildingBlock } from "../../src/docs/templates";
import { moveInTable, moveLine, setCells } from "../../src/docs/typing";
import { plainOf, richExtensions, validRich, type Rich } from "../../src/write/engine";
import { DEFAULT_SETUP, exportBody, type PageSetup } from "../../src/write/export";
import { marginTexts, pageNumber } from "../../src/write/margins";
import { dragCrop, isEdited, NO_EDIT, readEdit } from "../../src/write/picture";
import { keepVersion } from "../../src/write/versions";

const p = (text: string): Rich => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...l: string[]): Rich => ({ type: "doc", content: l.map(p) });
const open = (html: string) => new Editor({ extensions: richExtensions(), content: html });

test("comparing marks the words that changed, the lines added and the lines removed", () => {
  const r = compareDocs(doc("one two three", "stays", "goes away"), doc("one 2 three", "stays", "stays", "brand new"));
  expect(validRich(r.doc)).toBe(true);
  const marks: string[] = [];
  for (const b of r.doc.content!) for (const n of b.content ?? []) if (n.marks) marks.push(`${n.marks[0].type}:${n.text}`);
  expect(marks).toContain("deletion:two");
  expect(marks).toContain("insertion:2");
  expect(marks.filter((m) => m.startsWith("deletion")).join(" ")).toContain("goes");
  expect(plainOf(r.doc)).toContain("brand new");
  expect(compareDocs(doc("a"), doc("a")).changes).toBe(0);
});

const s = (o: Partial<PageSetup>) => ({ ...DEFAULT_SETUP, ...o });
test("the margins of a page: first, even, and its number", () => {
  const one = s({ header: "رأس", skipFirst: true, firstHeader: "غلاف", numbers: "center", numberText: "صفحة {n} من {total}" });
  expect(marginTexts(one, 1, 3)).toEqual([{ text: "غلاف", kind: "header", top: true, side: "center" }]);
  expect(marginTexts(one, 2, 3).map((m) => m.text)).toEqual(["رأس", "صفحة 2 من 3"]);
  const two = s({ header: "Odd", oddEven: true, evenHeader: "Even", headAlign: "start", numbers: "end", numberStyle: "roman", numbersTop: true, startAt: 3 });
  expect(marginTexts(two, 1, 2)).toEqual([{ text: "Odd", kind: "header", top: true, side: "left" }, { text: "iii", kind: "number", top: true, side: "right" }]);
  expect(marginTexts(two, 2, 2)).toEqual([{ text: "Even", kind: "header", top: true, side: "left" }, { text: "iv", kind: "number", top: true, side: "left" }]);
  // A footer in the middle gives its place to a number there.
  expect(marginTexts(s({ footer: "تذييل", numbers: "center" }), 1, 1).map((m) => m.side)).toEqual(["right", "center"]);
  expect(pageNumber(12, "hindi")).toBe("١٢");
});

test("cards beside the text never cover each other; the one being read keeps its place", () => {
  expect(stackCards([{ y: 0, h: 50 }, { y: 10, h: 50 }, { y: 300, h: 50 }])).toEqual([0, 58, 300]);
  expect(stackCards([{ y: 100, h: 50 }, { y: 110, h: 50 }, { y: 120, h: 20 }], 1)).toEqual([52, 110, 168]);
  expect(stackCards([{ y: 5, h: 50 }, { y: 10, h: 50 }], 1)).toEqual([0, 58]);
});

test("sources are written as their style asks, in either language", () => {
  const book: Source = { id: "1", kind: "book", author: "Khatib, Sara", title: "Paper", year: "2024", in: "Dar", url: "" };
  const text = (x: Source, st: "apa" | "mla" | "chicago") => entry(x, st).map((q) => q.text).join("");
  expect(text(book, "apa")).toBe("Khatib, Sara (2024). Paper. Dar.");
  expect(text(book, "mla")).toBe("Khatib, Sara. Paper. Dar, 2024.");
  expect(inText(book, "apa")).toBe("(Khatib, 2024)");
  expect(inText({ ...book, author: "سارة الخطيب", title: "ورق", year: "" }, "apa")).toBe("(سارة الخطيب، د.ت)");
  expect(sortSources([book, { ...book, id: "2", author: "أحمد" }]).map((x) => x.id)).toEqual(["2", "1"]);
  expect(cleanSources([{ id: "x", kind: "??", title: 5 }, null])).toEqual([{ id: "x", kind: "book", author: "", title: "", year: "", in: "", url: "" }]);
});

test("a crop stays inside the picture", () => {
  expect(dragCrop([0, 0, 0, 0], "tl", 0.2, 0.1)).toEqual([0.1, 0, 0, 0.2]);
  expect(dragCrop([0, 0, 0, 0.5], "tr", -2, 0)[1]).toBeCloseTo(0.45);
  expect(dragCrop([0.1, 0.1, 0.1, 0.1], "move", 5, -5)).toEqual([0, 0, 0.2, 0.2]);
  expect(isEdited(readEdit("nonsense"))).toBe(false);
  expect(readEdit('{"turn":45,"bright":900,"crop":[0.6,0,0.6,0]}')).toEqual({ ...NO_EDIT, bright: 200 });
});

test("ready parts open in the editor, in both languages", () => {
  for (const lang of ["ar", "en"] as const)
    for (const id of BUILDING_BLOCKS) {
      const e = open(buildingBlock(id, lang, lang, 0));
      expect(validRich(e.getJSON())).toBe(true);
      e.destroy();
    }
  const e = open(buildingBlock("tracker", "en", "en", 0));
  expect(plainOf(e.getJSON())).toContain("Not started");
  const html = exportBody(e.getHTML());
  expect(html).not.toContain("data-options");
  expect(html).toContain("<thead>");
  e.destroy();
});

test("rows, columns and lines move; cells take a border", () => {
  const e = open("<table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table><p>one</p><p>two</p>");
  e.commands.setTextSelection(3);
  expect(moveInTable(e, "row", 1)).toBe(true);
  expect(plainOf(e.getJSON()).replace(/\s+/g, "")).toBe("cdabonetwo");
  e.commands.setTextSelection(3);
  setCells(e, { line: "2 #cc0000" }, true);
  expect(e.getHTML().match(/data-line="2 #cc0000"/g)).toHaveLength(4);
  const at = e.state.doc.child(0).nodeSize + 1;
  e.commands.setTextSelection(at);
  expect(moveLine(e, 1)).toBe(true);
  expect(plainOf(e.getJSON())).toMatch(/two\none$/);
  expect(moveLine(e, 1)).toBe(false);
  e.destroy();
});

test("a version with a name outlives the others", () => {
  const v = (at: number, name?: string) => ({ at, title: "", doc: doc(String(at)), ...(name ? { name } : {}) });
  const M = 11 * 60_000;
  let list = [v(0, "first")];
  for (let i = 1; i < 30; i++) list = keepVersion(list, v(i * M), doc("now"));
  expect(list).toHaveLength(21);
  expect(list.at(-1)?.name).toBe("first");
});
