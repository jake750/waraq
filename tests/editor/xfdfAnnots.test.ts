// @vitest-environment happy-dom
import { marksToXfdf, xfdfToMarks } from "../../src/editor/xfdfAnnots";
import type { Mark } from "../../src/editor/marks";

const marks: Mark[] = [
  { id: "h", page: 0, kind: "highlight", rects: [{ x: 10, y: 20, w: 100, h: 12 }], color: [1, 1, 0], text: "مهم" },
  { id: "s", page: 1, kind: "squiggly", rects: [{ x: 5, y: 5, w: 50, h: 10 }], color: [1, 0, 0] },
  { id: "c", page: 0, kind: "rect", a: [10, 10], b: [60, 40], color: [1, 0, 0], width: 2, cloud: true },
  { id: "e", page: 0, kind: "ellipse", a: [0, 0], b: [20, 10], color: [0, 0, 1], width: 1, fill: 1, dash: true },
  { id: "a", page: 0, kind: "arrow", a: [0, 0], b: [30, 40], color: [0, 0, 0], width: 1.5 },
  { id: "i", page: 0, kind: "ink", paths: [[[1, 1], [2, 3], [4, 4]]], color: [0, 0, 1], width: 2, opacity: 0.4 },
  { id: "t", page: 0, kind: "text", at: [100, 500], width: 200, text: "مربع & نص", size: 14, color: [0, 0, 0.5], align: "end" },
  { id: "n", page: 0, kind: "note", at: [300, 700], text: "سؤال؟", color: [1, 0.8, 0], replies: [{ text: "جواب", date: Date.UTC(2026, 11, 15, 8) }], status: "done" },
  { id: "k", page: 0, kind: "note", caret: true, at: [50, 50], text: "insert", color: [0, 0, 1] },
  // Not comments: left out.
  { id: "r", page: 0, kind: "rect", a: [0, 0], b: [5, 5], color: [0, 0, 0], width: 0, fill: 1, redact: true },
  { id: "l", page: 0, kind: "rect", a: [0, 0], b: [5, 5], color: [0, 0, 1], width: 1, link: { page: 1 } },
];

test("comments go out as XFDF and come back as the same marks", () => {
  const xml = marksToXfdf(marks, "book & notes.pdf");
  expect(xml).toContain('<f href="book &amp; notes.pdf"/>');
  expect(xml).toContain('<square page="0"');
  expect(xml).toContain('style="cloudy"');
  expect(xml).toContain('inreplyto="n" replyType="reply"');
  expect(xml).toContain('state="Completed" statemodel="Review"');
  expect(xml).not.toContain('name="r"');
  expect(xml).not.toContain('name="l"');
  const back = xfdfToMarks(xml, 2)!;
  expect(back.skipped).toBe(0);
  const strip = (m: Mark) => {
    const { id: _id, ...rest } = m;
    return rest;
  };
  expect(back.marks.map(strip)).toEqual(marks.filter((m) => m.id !== "r" && m.id !== "l").map(strip));
});

test("not XFDF, or comments on pages the file lacks", () => {
  expect(xfdfToMarks("<html/>", 3)).toBeNull();
  expect(xfdfToMarks("nonsense <", 3)).toBeNull();
  const xml = `<?xml version="1.0"?><xfdf xmlns="http://ns.adobe.com/xfdf/"><annots><text page="7" rect="0,0,20,20"/><stamp page="0" rect="0,0,20,20"/><text page="0" rect="0,0,20,20" name="x"><contents>hi</contents></text></annots></xfdf>`;
  const r = xfdfToMarks(xml, 2)!;
  expect(r.marks).toHaveLength(1);
  expect(r.skipped).toBe(2);
});
