import { expect, test } from "vitest";
import JSZip from "jszip";
import { commentEntries, commentsAsDocx, commentsAsText } from "../../src/editor/exportComments";
import type { SummaryStrings } from "../../src/editor/summary";
import type { Mark } from "../../src/editor/marks";

const s: SummaryStrings = { title: "التعليقات على مشهد.pdf", page: (n) => `صفحة ${n}`, more: "تابع", label: (m) => m.kind, status: () => null };
const r = [{ x: 0, y: 0, w: 10, h: 10 }];
const marks: Mark[] = [
  { id: "b", page: 2, kind: "strike", rects: r, color: [1, 0, 0], text: "الورقة", replace: "الصفحة" },
  { id: "a", page: 0, kind: "highlight", rects: r, color: [1, 1, 0], text: "سامي: أين كنت؟", comment: "السطر طويل" },
  { id: "c", page: 0, kind: "note", at: [0, 0], text: "مشهد ممتاز", color: [1, 1, 0] },
];

test("groups the comments by page, in page order", () => {
  const e = commentEntries(marks, s);
  expect(e.map((p) => p.page)).toEqual([0, 2]);
  expect(e[0].entries[0]).toEqual(["1. highlight", "«سامي: أين كنت؟»", "السطر طويل"]);
});

test("writes the comments as plain text", () => {
  expect(commentsAsText(marks, s)).toBe("التعليقات على مشهد.pdf\n\nصفحة 1\n\n1. highlight\n«سامي: أين كنت؟»\nالسطر طويل\n\n2. note\nمشهد ممتاز\n\nصفحة 3\n\n1. strike\n«الورقة»\n→ الصفحة\n");
});

test("writes the comments as a Word file, right to left where Arabic", async () => {
  const bytes = await commentsAsDocx(marks, s);
  const xml = await (await JSZip.loadAsync(bytes)).file("word/document.xml")!.async("string");
  expect(xml).toContain("السطر طويل");
  expect(xml).toContain("→ الصفحة");
  expect(xml).toContain("<w:bidi/>");
});
