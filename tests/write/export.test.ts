// @vitest-environment happy-dom
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { expect, test } from "vitest";
import { cssColor, cssPt } from "../../src/convert/css";
import { htmlDocument } from "../../src/convert/fromHtml";
import { odfBody } from "../../src/convert/toOdt";
import { DEFAULT_SETUP, exportBody, makeFile, makePages, type OutDeps } from "../../src/write/export";

const html =
  '<p data-role="title">تقرير</p><h1 dir="auto">مقدمة</h1><p dir="auto" style="text-align: right; line-height: 2">نص <span style="color: rgb(255, 0, 0); font-size: 18pt; font-family: Arial">أحمر</span> و<s>مشطوب</s> x<sup>2</sup></p><p></p>' +
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>اشتري خبز</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"></label><div><p>أسمر</p></div></li></ul></div></li></ul>' +
  '<ol style="list-style-type: lower-alpha"><li><p>one</p><ul><li><p>inner</p></li></ul></li></ol><div data-page-break=""></div><div data-toc="" data-title="المحتويات"></div>' +
  '<table><tbody><tr><th><p>A</p></th><th colspan="2"><p>B</p></th></tr><tr><td data-fill="#fff2a8" style="background-color: #fff2a8"><p>1</p></td><td><p>2</p></td><td><p>3</p></td></tr></tbody></table><div data-audio="" data-src="data:audio/webm;base64,AAAA">تسجيل (0:12)</div>';

const printed: string[] = [];
const deps: OutDeps = {
  printPdf: async (h) => {
    printed.push(h);
    const d = await PDFDocument.create();
    d.addPage([595, 842]);
    d.addPage([595, 842]);
    return d.save();
  },
  fontCss: async () => "",
  longPicture: async () => new Uint8Array([1]),
  pagePictures: async (pdf) => Array.from({ length: (await PDFDocument.load(pdf)).getPageCount() }, (_, i) => new Uint8Array([i])),
};
const text = async (f: "txt" | "md" | "html") => new TextDecoder().decode(await makeFile(f, "t", html, DEFAULT_SETUP, deps));

test("to-dos, recordings and the contents list become plain text any writer knows", async () => {
  const out = exportBody(html);
  expect(out).not.toMatch(/<input|data-audio|data-src|data-toc/);
  expect(out).toContain("☑ ");
  expect(out).toContain('href="#h1"');
  const t = await text("txt");
  expect(t).toContain("☑ اشتري خبز");
  expect(t).toContain("☐ أسمر");
  expect(t).toContain("[تسجيل (0:12)]");
  expect(await text("md")).toContain("# مقدمة");
  expect(await text("html")).toContain("waraq-abjad");
});

test("Word keeps colours, sizes, lists, spans, page setup, header and numbers", async () => {
  const bytes = await makeFile("docx", "تقرير", html, { ...DEFAULT_SETUP, size: "A5", margins: [10, 15, 20, 25], header: "رأس", numbers: "center", skipFirst: true, color: "#FFF8E1" }, deps);
  const zip = await JSZip.loadAsync(bytes);
  const x = await zip.file("word/document.xml")!.async("string");
  expect(x).toContain('w:val="FF0000"');
  expect(x).toContain('<w:sz w:val="36"/>');
  expect(x).toContain("<w:strike/>");
  expect(x).toContain('w:val="superscript"');
  expect(x).toContain('w:val="Title"');
  expect(x).toContain('<w:gridSpan w:val="2"/>');
  expect(x).toContain('w:fill="FFF2A8"');
  expect(x).toContain('<w:br w:type="page"/>');
  expect(x).toContain("<w:titlePg/>");
  // 148 × 210 mm, 10 mm on top, 25 mm at the left.
  expect(x).toMatch(/<w:pgSz w:w="8391" w:h="11906"/);
  expect(x).toMatch(/w:top="567"[^>]*w:left="1417"|w:left="1417"[^>]*w:top="567"/);
  const names = Object.keys(zip.files);
  expect(names.some((n) => /word\/header\d/.test(n))).toBe(true);
  expect(await zip.file("word/numbering.xml")!.async("string")).toContain('w:val="lowerLetter"');
});

test("in a right-to-left paragraph of a Word file, the page's right side is the line's start", async () => {
  const x = await (await JSZip.loadAsync(await makeFile("docx", "t", '<p dir="rtl" style="text-align: right">نص</p><p dir="rtl" style="text-align: left">نص</p>', DEFAULT_SETUP, deps))).file("word/document.xml")!.async("string");
  expect([...x.matchAll(/<w:jc w:val="(\w+)"/g)].map((m) => m[1])).toEqual(["start", "end"]);
});

test("the printed page has the margins, the typeface and the size of the document", async () => {
  const pdf = await makeFile("pdf", "t", html, { ...DEFAULT_SETUP, margins: [10, 15, 20, 25], numbers: "end", color: "#FFF8E1" }, deps);
  const h = printed.at(-1)!;
  expect(h).toContain("margin: 10mm 15mm 20mm 25mm;");
  expect(h).toContain("font-size: 12pt; line-height: 1.6");
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  // A converted file's page is as it always was.
  expect(htmlDocument("t", "")).toContain("margin: 18mm;");
});

test("ODT keeps colours, sizes and alignment in styles of their own", () => {
  const { xml, styles } = odfBody(exportBody(html));
  expect(styles).toContain('fo:color="#FF0000"');
  expect(styles).toContain('fo:font-size="18pt"');
  expect(styles).toContain('fo:text-align="right"');
  expect(styles).toContain('fo:break-after="page"');
  const doc = new DOMParser().parseFromString(`<x xmlns:text="t" xmlns:style="s" xmlns:fo="f" xmlns:table="b" xmlns:office="o" xmlns:xlink="l" xmlns:draw="d" xmlns:svg="v">${styles}${xml}</x>`, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
});

test("colours and lengths from inline styles", () => {
  expect(cssColor("#abc")).toBe("#AABBCC");
  expect(cssColor("rgba(1, 2, 3, 0)")).toBeNull();
  expect(cssColor("var(--x)")).toBeNull();
  expect(cssPt("16px")).toBe(12);
  expect(cssPt("2em")).toBe(24);
  expect(cssPt("10%")).toBeNull();
});

const rich =
  '<h1 dir="auto">الفصل الأول</h1><p dir="auto">جملة<sup data-footnote="المصدر: كتاب"></sup> ثم <a href="#%D8%A7%D9%84%D9%81%D8%B5%D9%84%20%D8%A7%D9%84%D8%A3%D9%88%D9%84">رابط</a> و<a href="#here">مكان</a></p>' +
  '<p>a<sup data-footnote="Second note"></sup> <span data-math="\\frac{a}{b}+x^2">a/b + x²</span><span data-bookmark="here"></span> <span data-status="done" style="background-color: #cdeecf; color: #0d4a1e">تم</span></p>' +
  '<div data-timeline=""><div data-step=""><p>2026</p><p>بداية</p></div></div><div data-file="" data-src="data:text/plain;base64,QQ==" data-name="a.txt">a.txt (1 KB)</div>' +
  '<p><span data-comment="c1">كلام <strong>مهم</strong></span></p>';
const file = async (bytes: Uint8Array, path: string) => (await JSZip.loadAsync(bytes)).file(path)!.async("string");

test("footnotes, equations, bookmarks, timelines and files reach the text formats", async () => {
  const of = async (f: "txt" | "md") => new TextDecoder().decode(await makeFile(f, "t", rich, DEFAULT_SETUP, deps));
  const t = await of("txt");
  expect(t).toContain("جملة[1]");
  expect(t).toContain("[1] المصدر: كتاب");
  expect(t).toContain("a/b + x²");
  expect(t).toContain("● 2026");
  expect(t).toContain("[a.txt (1 KB)]");
  const m = await of("md");
  expect(m).toContain("جملة[^1]");
  expect(m).toContain("[^2]: Second note");
});

test("a drawn page gets MathML, linked notes and links that land on their heading or bookmark", () => {
  const out = exportBody(rich, "pdf");
  expect(out).toMatch(/<math[^>]*>.*<mfrac>/);
  expect(out).toContain('href="#fn1"');
  expect(out).toContain('id="fn2"');
  expect(out).toContain('href="#bm1"');
  expect(out).toMatch(/<h1[^>]*id="h1"/);
  expect(out).toContain('href="#h1"');
  expect(out).not.toMatch(/data-src|data-comment|data-bookmark/);
});

test("Word gets real footnotes, equations, bookmarks and the comments", async () => {
  const bytes = await makeFile("docx", "t", rich, DEFAULT_SETUP, deps, undefined, [
    { id: "c1", text: "راجع هذا", at: 0 },
    { id: "gone", text: "deleted words", at: 0 },
  ]);
  const x = await file(bytes, "word/document.xml");
  expect(x.match(/<w:footnoteReference /g)).toHaveLength(2);
  expect(x).toContain("<m:f>");
  expect(x).toContain('w:name="bm1"');
  expect(x).toContain('w:anchor="h1"');
  expect(x.match(/<w:commentRangeStart/g)).toHaveLength(1);
  expect(x.match(/<w:commentRangeEnd/g)).toHaveLength(1);
  expect(x.indexOf("commentRangeEnd")).toBeGreaterThan(x.indexOf("مهم"));
  expect(await file(bytes, "word/footnotes.xml")).toContain("المصدر: كتاب");
  const c = await file(bytes, "word/comments.xml");
  expect(c).toContain("راجع هذا");
  expect(c).not.toContain("deleted words");
});

test("ODT keeps the notes at their marks, and EPUB says it holds equations", async () => {
  const { xml } = odfBody(exportBody(rich, "odt"));
  expect(xml.match(/<text:note /g)).toHaveLength(2);
  expect(xml.match(/المصدر/g)).toHaveLength(1);
  expect(xml).toContain('<text:bookmark text:name="bm1"/>');
  expect(await file(await makeFile("epub", "t", rich, DEFAULT_SETUP, deps), "OEBPS/content.opf")).toContain('properties="mathml"');
});

test("the document's own styles are written on its lines, but not over what a line says itself", async () => {
  const styles = { h1: { color: "#112233", sizePt: 30 }, body: { color: "#445566" } };
  const src = '<h1>A</h1><h1 style="color: #ff0000">B</h1><p>c</p><p data-role="caption">d</p>';
  const x = await file(await makeFile("docx", "t", src, { ...DEFAULT_SETUP, styles }, deps), "word/document.xml");
  expect(x).toContain('w:val="112233"');
  expect(x).toContain('w:val="FF0000"');
  expect(x.match(/445566/g)).toHaveLength(1);
  expect(odfBody(exportBody(src, "odt", styles)).styles).toContain('fo:color="#112233"');
});

test("page pictures: one for every page", async () => {
  expect(await makePages("t", rich, DEFAULT_SETUP, deps)).toHaveLength(2);
});
