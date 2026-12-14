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
