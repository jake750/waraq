import { replaceAll, replaceText, type ReplaceDeps } from "../../src/editor/findReplace";
import type { PageLayout } from "../../src/text/search";
import type { Mark } from "../../src/editor/marks";

const o = { matchCase: false, wholeWord: false };

test("replaces every match, counting them", () => {
  expect(replaceText("the cat and the hat", "the", "a", o)).toEqual({ text: "a cat and a hat", count: 2 });
  expect(replaceText("The end", "the", "a", o)).toEqual({ text: "a end", count: 1 });
  expect(replaceText("The end", "the", "a", { ...o, matchCase: true }).count).toBe(0);
});

test("whole words only, in Arabic too", () => {
  expect(replaceText("cat catalog cat", "cat", "dog", { ...o, wholeWord: true }).text).toBe("dog catalog dog");
  expect(replaceText("الكتاب كتاب كتابة", "كتاب", "سفر", { ...o, wholeWord: true }).text).toBe("الكتاب سفر كتابة");
});

test("special characters are taken literally", () => {
  expect(replaceText("a.b (c)", "(c)", "[d]", o).text).toBe("a.b [d]");
  expect(replaceText("price $5", "$5", "$6", o).text).toBe("price $6");
});

// One line, "hello world", each letter 6 wide at y 700.
function line(text: string, y: number): PageLayout {
  return { text, boxes: [...text].map((_, i) => ({ x: 72 + i * 6, y, w: 6, h: 13.2 })) } as PageLayout;
}
const deps: ReplaceDeps = {
  page: async () => ({ fontName: async () => "Helvetica", colours: () => ({ ink: [0, 0, 0], paper: [1, 1, 1] }), done() {} }),
  fitted: async (p) => ({ size: p.size, lh: p.lh }),
};

test("a matching paragraph becomes a text box over its lines; others are left", async () => {
  const r = await replaceAll([line("hello world", 700), line("nothing here", 700)], [], "world", "there", o, deps);
  expect(r.count).toBe(1);
  expect(r.add).toHaveLength(1);
  const m = r.add[0] as Extract<Mark, { kind: "text" }>;
  expect(m).toMatchObject({ page: 0, kind: "text", text: "hello there" });
  expect(m.cover?.length).toBe(1);
});

test("a paragraph already turned into a box has its box's words changed instead", async () => {
  const first = await replaceAll([line("hello world", 700)], [], "world", "there", o, deps);
  const again = await replaceAll([line("hello world", 700)], first.add, "hello", "hi", o, deps);
  expect(again.add).toHaveLength(0);
  expect(again.update).toEqual([{ id: first.add[0].id, patch: { text: "hi there" } }]);
});
