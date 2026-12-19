// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import JSZip from "jszip";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { expect, test } from "vitest";
import { compareDocs } from "../../src/docs/compare";
import { breakRuns, cleanSetup, type Unit } from "../../src/docs/docs";
import { groupLines, numberLines } from "../../src/docs/lines";
import { DESK, pageBox, papersOf, textRoom } from "../../src/docs/pages";
import { afterTurned, turnedAt, turnPages } from "../../src/docs/turn";
import { richExtensions, validRich, type Rich } from "../../src/write/engine";
import { DEFAULT_SETUP, makeFile, type OutDeps } from "../../src/write/export";
import { cutPieces, joinPieces } from "../../src/write/pieces";
import { nextStop, pointAt, readStops, tabWidth, writeStops } from "../../src/write/stops";

const open = (html: string) => new Editor({ extensions: richExtensions(), content: html });
/** The cursor in the first paragraph with these words. */
const into = (e: Editor, words: string) =>
  e.state.doc.descendants((n, pos) => {
    if (n.isText && n.text!.includes(words)) e.commands.setTextSelection(pos + 1);
  });
const kinds = (e: Editor) => e.state.doc.content.content.map((n) => n.type.name);

test("turned pages are a run of their own, in their own height", () => {
  const block = (at: number, top: number, h: number): Unit => ({ at, top, bottom: top + h });
  const units: Unit[] = [block(0, 0, 60), { ...block(10, 60, 90), turned: true, kids: () => [block(11, 60, 40), block(12, 100, 50)] }, block(20, 150, 30)];
  const r = breakRuns(units, { base: 100, turned: 70 });
  expect(r.papers).toEqual([false, true, true, false]);
  expect(r.breaks.map((b) => [b.at, b.end, b.limit])).toEqual([
    [10, 60, 100],
    [12, 100, 130],
    [20, 150, 170],
  ]);
  expect(breakRuns([], { base: 100, turned: 70 }).papers).toEqual([false]);
});
test("papers lie one under the other, each in its size", () => {
  const p = papersOf(DEFAULT_SETUP, [false, true, false]);
  const a = pageBox(DEFAULT_SETUP);
  expect(p[1].w).toBeCloseTo(a.h);
  expect(p[1].top).toBeCloseTo(a.h + DESK);
  expect(p[2].top).toBeCloseTo(a.h + a.w + DESK * 2);
  expect(textRoom(DEFAULT_SETUP).turned).toBeGreaterThan(textRoom(DEFAULT_SETUP).base);
});

test("a paragraph's page is turned, turned back, and the text goes on after it", () => {
  const e = open("<p>one</p><div data-page-break></div><p>two</p><p>three</p>");
  into(e, "two");
  turnPages(e);
  // The turn is a break itself: the page break beside it would leave an empty page.
  expect(kinds(e)).toEqual(["paragraph", "turned", "paragraph"]);
  expect(turnedAt(e)?.node.textContent).toBe("two");
  expect(validRich(e.getJSON() as Rich)).toBe(true);
  expect(open(e.getHTML()).getHTML()).toBe(e.getHTML());
  turnPages(e);
  expect(kinds(e)).toEqual(["paragraph", "paragraph", "paragraph"]);
  const last = open("<p>a</p><p>b</p>");
  into(last, "b");
  turnPages(last);
  afterTurned(last);
  expect(kinds(last)).toEqual(["paragraph", "turned", "paragraph"]);
  expect(turnedAt(last)).toBeNull();
});
test("comparing looks inside turned pages", () => {
  const doc = (w: string): Rich => ({ type: "doc", content: [{ type: "turned", content: [{ type: "paragraph", content: [{ type: "text", text: `one ${w} three` }] }] }] });
  const r = compareDocs(doc("two"), doc("2"));
  expect(validRich(r.doc)).toBe(true);
  expect(r.doc.content).toHaveLength(1);
  expect(JSON.stringify(r.doc)).toContain('"deletion"');
});

test("tab stops are read, sorted and written", () => {
  expect(readStops("c240 96 e480 x 0 96.5")).toEqual([{ kind: "s", at: 96 }, { kind: "c", at: 240 }, { kind: "e", at: 480 }]);
  expect(writeStops([{ kind: "e", at: 300.04 }, { kind: "s", at: 100 }])).toBe("100 e300");
  expect(writeStops([])).toBeNull();
});
test("a tab reaches its stop, whichever way the words sit on it", () => {
  const own = readStops("100 c200 e300");
  expect(nextStop(20, own, 600)).toMatchObject({ at: 100 });
  expect(nextStop(320, own, 600)).toEqual({ at: 336, kind: "s" });
  expect(nextStop(590, [], 600)).toBeNull();
  expect(tabWidth(20, { at: 100, kind: "s" }, 0)).toBe(80);
  expect(tabWidth(120, { at: 200, kind: "c" }, 40)).toBeCloseTo(59.7);
  expect(tabWidth(220, { at: 300, kind: "e" }, 30)).toBeCloseTo(49.7);
  expect(tabWidth(220, { at: 300, kind: "e" }, 200)).toBe(0);
});
test("numbers line up by their decimal point", () => {
  expect(pointAt("12.50 LYD")).toBe(2);
  expect(pointAt("1,234.5")).toBe(5);
  expect(pointAt("1,234")).toBe(5);
  expect(pointAt("3,5")).toBe(1);
  expect(pointAt("١٢٫٥")).toBe(2);
  expect(pointAt("word")).toBe(4);
});

test("boxes of words make lines, numbered through or page by page", () => {
  expect(groupLines([{ top: 0, bottom: 20 }, { top: 4, bottom: 16 }, { top: 24, bottom: 44 }])).toEqual([{ top: 0, bottom: 20 }, { top: 24, bottom: 44 }]);
  expect(numberLines([0, 0, 1, 1, 2], "all")).toEqual([1, 2, 3, 4, 5]);
  expect(numberLines([0, 0, 1, 1, 2], "page")).toEqual([1, 2, 1, 2, 1]);
  expect(cleanSetup({ lineNumbers: "odd" as never }).lineNumbers).toBeNull();
  expect(cleanSetup({ lineNumbers: "page" }).lineNumbers).toBe("page");
});

const body =
  '<p dir="rtl" data-stops="96 e300">الصنف<span data-tab="" style="padding-inline-start: 20px">\t</span>السعر</p><p><a href="#far">go</a></p>' +
  '<div data-turned=""><h2 id="far">Wide</h2><p>x<span data-ln="left" style="line-height: 24px">7</span> y</p></div><p>after</p>';
const deps = (seen: { html: string; landscape: boolean; margins?: number[] }[] = []): OutDeps => ({
  printPdf: async (html, o) => {
    seen.push({ html, landscape: o.landscape, margins: o.margins });
    const d = await PDFDocument.create();
    d.addPage(o.landscape ? [842, 595] : [595, 842]);
    return d.save();
  },
  fontCss: async () => "",
  longPicture: async () => new Uint8Array([1]),
  pagePictures: async () => [],
});

test("each way round is printed on its own, and the pages joined", async () => {
  const seen: { html: string; landscape: boolean; margins?: number[] }[] = [];
  const pdf = await PDFDocument.load(await makeFile("pdf", "t", body, DEFAULT_SETUP, deps(seen)));
  expect(seen.map((s) => s.landscape)).toEqual([false, true, false]);
  expect(pdf.getPages().map((p) => p.getWidth())).toEqual([595, 842, 595]);
  // Print engines draw nothing in a page's own margins: with line numbers the sides are the body's.
  expect(seen[1].margins).toEqual([DEFAULT_SETUP.margins[0], 0, DEFAULT_SETUP.margins[2], 0]);
  expect(seen[1].html).toContain("data-ln");
  expect(cutPieces("<p>a</p>")).toEqual([{ html: "<p>a</p>", turned: false }]);
});
test("a link between two pieces lands on its page", async () => {
  const made = await Promise.all(
    cutPieces(body).map(async ({ html }) => {
      const d = await PDFDocument.create();
      const page = d.addPage([595, 842]);
      const links = [...html.matchAll(/href="(https:\/\/waraq\.invalid[^"]+)"/g)].map((m) => d.context.register(d.context.obj({ Type: "Annot", Subtype: "Link", Rect: [10, 700, 60, 720], A: { S: "URI", URI: PDFString.of(m[1]) } })));
      page.node.set(PDFName.of("Annots"), d.context.obj(links));
      return d.save();
    }),
  );
  const out = await PDFDocument.load(await joinPieces(made, "t"));
  const annots = out.getPages().map((p) => p.node.Annots()?.asArray().length ?? 0);
  expect(annots).toEqual([1, 0, 0]);
  const link = out.getPage(0).node.Annots()!.lookup(0, PDFDict);
  expect(link.lookup(PDFName.of("Dest"), PDFArray).get(0)).toBe(out.getPage(1).ref);
  expect(new TextDecoder("latin1").decode(await out.save({ useObjectStreams: false }))).not.toContain("waraq.invalid");
});

test("Word gets a section for turned pages, tab stops and numbered lines", async () => {
  const x = await (await JSZip.loadAsync(await makeFile("docx", "t", body, { ...DEFAULT_SETUP, lineNumbers: "page", header: "رأس" }, deps()))).file("word/document.xml")!.async("string");
  expect(x.match(/<w:sectPr/g)).toHaveLength(3);
  expect(x.match(/w:orient="landscape"/g)).toHaveLength(1);
  expect(x.match(/<w:headerReference/g)).toHaveLength(1);
  expect(x.match(/<w:lnNumType[^>]*w:restart="newPage"/g)).toHaveLength(3);
  expect(x).toContain("<w:tab/>");
  expect(x).toMatch(/<w:tab w:val="(end|right)" w:pos="4500"\/>/);
  // The numbers drawn for the PDF are no words of the text.
  expect(x).not.toContain(">7<");
});
test("an empty line is one line in Word and ODT", async () => {
  const of = async (f: "docx" | "odt", n: string) => (await JSZip.loadAsync(await makeFile(f, "t", "<p>a</p><p></p><p>b</p>", DEFAULT_SETUP, deps()))).file(n)!.async("string");
  const [w, o] = await Promise.all([of("docx", "word/document.xml"), of("odt", "content.xml")]);
  expect(w.match(/<w:p>/g)).toHaveLength(3);
  expect(w).not.toContain("<w:br/>");
  expect(o).not.toContain("line-break");
});
test("ODT gets them too, and plain text keeps its tabs", async () => {
  const zip = await JSZip.loadAsync(await makeFile("odt", "t", body, { ...DEFAULT_SETUP, lineNumbers: "all" }, deps()));
  const [c, s] = await Promise.all(["content.xml", "styles.xml"].map((n) => zip.file(n)!.async("string")));
  expect(c).toContain('style:master-page-name="Turned"');
  expect(c).toContain('style:master-page-name="Standard"');
  expect(c).toContain("<text:tab/>");
  expect(c).toContain('style:position="7.94cm" style:type="right"');
  expect(s).toContain("text:linenumbering-configuration");
  expect(s).toContain('style:print-orientation="landscape"');
  expect(new TextDecoder().decode(await makeFile("txt", "t", body, DEFAULT_SETUP, deps()))).toContain("الصنف\tالسعر");
});
