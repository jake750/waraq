import { commentCount, commentsFrom, quoteUnder } from "../../src/reader/comments";
import type { PageLayout } from "../../src/text/search";

// "ab cd" on one line: each letter 10pt wide from x = 0, y 100..112.
const layout: PageLayout = {
  text: "ab cd",
  boxes: [0, 10, 20, 30, 40].map((x) => ({ x, y: 100, w: 10, h: 12 })),
};
const quad = (x1: number, x2: number) => [x1, 112, x2, 112, x1, 100, x2, 100];

test("the words under a highlight are read from the page", () => {
  expect(quoteUnder(layout, quad(0, 20))).toBe("ab");
  expect(quoteUnder(layout, [...quad(0, 10), ...quad(30, 50)])).toBe("a cd");
  expect(quoteUnder(layout, [])).toBe("");
});

test("comments come with kind, text, author and date; links and popups are left out", () => {
  const list = commentsFrom(
    [
      { id: "1R", subtype: "Highlight", rect: [0, 100, 20, 112], quadPoints: new Float32Array(quad(0, 20)), contentsObj: { str: " مهم " }, titleObj: { str: "سارة" }, modificationDate: "D:20261201093000Z" },
      { id: "2R", subtype: "Link", rect: [0, 0, 10, 10] },
      { id: "3R", subtype: "Popup", rect: [0, 0, 10, 10] },
      { id: "4R", subtype: "Text", rect: [0, 300, 20, 320], contents: "راجع هذا" },
    ],
    2,
    layout,
  );
  expect(list.map((c) => c.kind)).toEqual(["note", "highlight"]);
  const hl = list[1];
  expect(hl).toMatchObject({ page: 2, text: "مهم", author: "سارة", quote: "ab", date: Date.UTC(2026, 11, 1, 9, 30, 0) });
});

test("replies sit under the comment they answer and are counted", () => {
  const list = commentsFrom(
    [
      { id: "1R", subtype: "Text", rect: [0, 0, 10, 10], contents: "سؤال" },
      { id: "2R", subtype: "Text", rect: [0, 0, 10, 10], contents: "جواب", inReplyTo: "1R" },
      { id: "3R", subtype: "Text", rect: [0, 0, 10, 10], contents: "جواب آخر", inReplyTo: "2R" },
    ],
    1,
  );
  expect(list).toHaveLength(1);
  expect(list[0].replies[0].text).toBe("جواب");
  expect(list[0].replies[0].replies[0].text).toBe("جواب آخر");
  expect(commentCount(list)).toBe(3);
});

test("pdf.js's older quad shape (points per quad) is read too", () => {
  const [c] = commentsFrom([{ subtype: "Underline", rect: [0, 100, 20, 112], quadPoints: [[{ x: 0, y: 112 }, { x: 20, y: 112 }, { x: 0, y: 100 }, { x: 20, y: 100 }]] }], 1, layout);
  expect(c.quote).toBe("ab");
});

import { commentAuthors, commentsText, filterComments, type Comment } from "../../src/reader/comments";

const c = (id: string, page: number, author: string, text: string, extra: Partial<Comment> = {}): Comment => ({ id, page, kind: "note", text, author, rect: [0, 0, 1, 1], replies: [], ...extra });

describe("filtering and copying comments", () => {
  const list = [
    c("1", 1, "Ali", "تحقّق من الأرقام", { replies: [c("1r", 1, "Sara", "done")] }),
    c("2", 2, "Sara", "Typo here", { kind: "highlight", quote: "teh" }),
    c("3", 4, "", "no author"),
  ];
  it("lists each author once", () => {
    expect(commentAuthors(list)).toEqual(["Ali", "Sara"]);
  });
  it("filters by author and by words (replies and quotes count, hamza ignored)", () => {
    expect(filterComments(list, "Sara", "").map((x) => x.id)).toEqual(["2"]);
    expect(filterComments(list, null, "تحقق").map((x) => x.id)).toEqual(["1"]);
    expect(filterComments(list, null, "DONE").map((x) => x.id)).toEqual(["1"]);
    expect(filterComments(list, null, "teh").map((x) => x.id)).toEqual(["2"]);
  });
  it("copies as readable text with indented replies", () => {
    const text = commentsText(list.slice(0, 2), (x) => `Page ${x.page} · ${x.author}`);
    expect(text).toBe("Page 1 · Ali\nتحقّق من الأرقام\n    Page 1 · Sara\n    done\n\nPage 2 · Sara\n“teh”\nTypo here");
  });
});
