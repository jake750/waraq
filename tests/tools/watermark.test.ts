// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFDocument, degrees } from "pdf-lib";
import { centredAt, displayedToUser, fillTokens, headerFooterMarks } from "../../src/tools/watermark";
import { writeMarks } from "../../src/editor/write";
import { openPdf } from "../../src/pdf/openPdf";
import { pageText } from "../../src/text/search";

const box = { x: 0, y: 0, width: 600, height: 800 };

test("{n} and {total} become the page number and count", () => {
  expect(fillTokens("صفحة {n} من {total}", 3, 12)).toBe("صفحة 3 من 12");
});

test("a point on the displayed page lands in user space for every page turn", () => {
  expect(displayedToUser(box, 0, 10, 20)).toEqual([10, 780]);
  // Turned a quarter clockwise: the displayed top-left is the page's bottom-left.
  expect(displayedToUser(box, 90, 10, 20)).toEqual([20, 10]);
  expect(displayedToUser(box, 180, 10, 20)).toEqual([590, 20]);
  expect(displayedToUser(box, 270, 10, 20)).toEqual([580, 790]);
});

test("header and footer sit in the top and bottom margins, page numbers filled in, first page skippable", () => {
  const pages = [{ box, rot: 0 }, { box, rot: 0 }];
  const marks = headerFooterMarks(pages, { header: "تقرير", footer: "{n} / {total}", align: "center", size: 10, skipFirst: true });
  expect(marks.map((m) => [m.page, (m as { text: string }).text])).toEqual([[1, "تقرير"], [1, "2 / 2"]]);
  const [head, foot] = marks as Extract<typeof marks[number], { kind: "text" }>[];
  expect(head.at[1]).toBeGreaterThan(760);
  expect(foot.at[1]).toBeLessThan(60);
});

test("a picture turned about its corner still has its middle on the page's middle", () => {
  const [x, y] = centredAt([300, 400], 200, 50, 45);
  const a = Math.PI / 4;
  expect(x + 100 * Math.cos(a) - 25 * Math.sin(a)).toBeCloseTo(300);
  expect(y + 100 * Math.sin(a) + 25 * Math.cos(a)).toBeCloseTo(400);
});

test("the header is real, searchable text in the saved file", async () => {
  const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]).setRotation(degrees(0));
  const marks = headerFooterMarks([{ box, rot: 0 }], { header: "تقرير سنوي", footer: "", align: "center", size: 10, skipFirst: false });
  const out = await writeMarks(await pdf.save(), marks, { arabic: woff("arabic"), latin: woff("latin") }, { flatten: true });
  expect(await pageText(await openPdf(out), 0)).toContain("تقرير سنوي");
});

import { arabicDigits, tileAlong, tileCentres, watermarkPdf } from "../../src/tools/watermark";
import { PDFArray, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";

test("{date} and {file} are filled in, and numbers can be Arabic-Indic", () => {
  expect(fillTokens("{file} · {date} · {n}/{total}", 2, 10, { file: "تقرير", date: "2026-12-20", digits: "arabic" })).toBe("تقرير · 2026-12-20 · ٢/١٠");
  expect(arabicDigits("p 12")).toBe("p ١٢");
});

test("outer edge: right on odd pages and left on even, whichever the text's direction", () => {
  const pages = [0, 1].map(() => ({ box, rot: 0 }));
  const en = headerFooterMarks(pages, { header: "Report", footer: "", align: "outer", size: 10, skipFirst: false });
  const ar = headerFooterMarks(pages, { header: "تقرير", footer: "", align: "outer", size: 10, skipFirst: false });
  expect(en.map((m) => m.kind === "text" && m.align)).toEqual(["end", "start"]);
  expect(ar.map((m) => m.kind === "text" && m.align)).toEqual(["start", "end"]);
  expect(headerFooterMarks(pages, { header: "x", footer: "", align: "center", size: 10, skipFirst: false, only: [1] }).map((m) => m.page)).toEqual([1]);
});

test("a tiled watermark covers the page in staggered rows", () => {
  const c = tileCentres(600, 800, 200, 200);
  expect(c.length).toBeGreaterThan(10);
  expect(c.every(([x, y]) => x >= 0 && x <= 700 && y >= 0 && y <= 900)).toBe(true);
  expect(c[0][0]).not.toBe(c.find(([, y]) => y > 100)![0]);
  expect(tileCentres(10, 10, 0, 5)).toEqual([]);
  // Turned along the words: neighbours in a row stay a whole step apart in the words' direction.
  const turned = tileAlong(600, 800, 45, 300, 100);
  expect(turned.length).toBeGreaterThan(5);
  const near = turned.map(([x, y]) => Math.min(...turned.filter((p) => p[0] !== x || p[1] !== y).map(([u, v]) => Math.hypot(u - x, v - y))));
  expect(Math.min(...near)).toBeGreaterThanOrEqual(99);
});

test("a watermark behind the page is drawn first", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]).drawText("hello", { x: 10, y: 10 });
  pdf.addPage([300, 300]);
  const png = readFileSync("fixtures/office/sample.png");
  const out = await watermarkPdf(await pdf.save(), { bytes: png, w: 100, h: 50 }, { opacity: 0.2, diagonal: true, behind: true, only: [0] });
  const doc = await PDFDocument.load(out);
  const contents = (p: number) => doc.context.lookup(doc.getPage(p).node.get(PDFName.of("Contents")));
  const first = contents(0) as PDFArray;
  const firstStream = doc.context.lookup(first.get(0)) as PDFRawStream;
  expect(new TextDecoder().decode(decodePDFRawStream(firstStream).decode())).toMatch(/Do/);
  // The second page was not chosen: no picture on it.
  expect(String(doc.getPage(1).node.Resources() ?? "")).not.toMatch(/XObject/);
});
