// @vitest-environment happy-dom
import mammoth from "mammoth";
import { openPdf } from "../../src/pdf/openPdf";
import { linesOf, paragraphsOf, pdfToDocx, pdfToMarkdown, pdfToText } from "../../src/convert/fromPdf";
import { fx } from "../helpers";

const P1 = "الْكِتَابُ صَدِيقٌ لَا يَمَلُّ، يَفْتَحُ لَكَ أَبْوَابَهُ كُلَّمَا عُدْتَ إِلَيْهِ، وَيَحْفَظُ لَكَ مَا نَسِيتَ.".normalize("NFC");

test("lines carry size and baseline; page numbers are dropped", () => {
  // two body lines (size 12) close together, a gap, a heading (size 20), a lone page number
  const layout = {
    text: "عنوان\nسطر أول\nسطر ثان\n7",
    boxes: [
      ...Array(5).fill({ x: 0, y: 700 - 0.22 * 20, w: 10, h: 22 }),
      { x: 0, y: 0, w: 0, h: 0 },
      ...Array.from({ length: 7 }, (_, i) => ({ x: i * 6, y: 650 - 0.22 * 12, w: 6, h: 13.2 })),
      { x: 0, y: 0, w: 0, h: 0 },
      ...Array.from({ length: 7 }, (_, i) => ({ x: i * 6, y: 634 - 0.22 * 12, w: 6, h: 13.2 })),
      { x: 0, y: 0, w: 0, h: 0 },
      { x: 0, y: 40 - 0.22 * 12, w: 6, h: 13.2 },
    ],
  };
  const lines = linesOf(layout);
  expect(lines.map((l) => l.text)).toEqual(["عنوان", "سطر أول", "سطر ثان"]);
  expect(lines[0].size).toBeCloseTo(20, 0);
  expect(lines[1].baseline).toBeCloseTo(650, 0);
  const paras = paragraphsOf(lines, 12);
  expect(paras).toEqual([
    { text: "عنوان", heading: true, rtl: true },
    { text: "سطر أول سطر ثان", heading: false, rtl: true },
  ]);
});

test("Arabic book → text in reading order with the vowelled sentence", async () => {
  const doc = await openPdf(fx("arabic-book.pdf"));
  const t = await pdfToText(doc);
  expect(t.normalize("NFC")).toContain(P1);
  expect(t).toMatch(/الفصل الأول/);
});

test("Arabic book → Markdown with chapter headings", async () => {
  const md = await pdfToMarkdown(await openPdf(fx("arabic-book.pdf")));
  expect(md).toMatch(/^# الفصل الأول$/m);
});

test("PDF → DOCX reopens with Arabic text", async () => {
  const bytes = await pdfToDocx(await openPdf(fx("arabic-book.pdf")));
  const back = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer, buffer: bytes } as never);
  expect(back.value.normalize("NFC")).toContain(P1);
});

test("English two-column text is extracted", async () => {
  expect(await pdfToText(await openPdf(fx("english-two-column.pdf")))).toMatch(/lighthouse/);
});

test("separate lines of a LibreOffice PDF stay separate paragraphs", async () => {
  const doc = await openPdf(fx("office/sample-lo.pdf"));
  const paras = (await pdfToText(doc)).split("\n\n").map((p) => p.trim());
  expect(paras).toContain("هذا تقرير تجريبي مكتوب لاختبار تحويل المستندات العربية.");
  expect(paras).toContain("This paragraph mixes English with العربية in one line.");
  expect(paras).toContain("● First point");
  expect(paras).toContain("ورق 10 50");
});

test("a line's width, size and table cells come from its own boxes only", () => {
  const box = (x: number, w = 6) => ({ x, y: 100, w, h: 11 });
  const layout = {
    text: "ab c\n\nxy",
    boxes: [box(10), box(16), box(22, 40), box(62), { x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 }, box(200), box(206)],
  };
  const [a, b] = linesOf(layout);
  expect(a).toMatchObject({ text: "ab c", width: 58, cells: true, parts: ["ab", "c"] });
  expect(a.size).toBeCloseTo(10);
  expect(b).toMatchObject({ text: "xy", width: 12, cells: false });
});

test("a change of direction still splits paragraphs", () => {
  const line = (text: string, baseline: number) => ({ text, size: 12, baseline, width: 100, cells: false });
  const paras = paragraphsOf([line("سطر عربي", 700), line("English line", 686), line("more English", 672)], 12);
  expect(paras.map((p) => [p.text, p.rtl])).toEqual([
    ["سطر عربي", true],
    ["English line more English", false],
  ]);
});
