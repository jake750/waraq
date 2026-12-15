import { countText } from "../../src/reader/wordCount";

test("words and characters, Arabic with its marks, Latin and numbers", () => {
  expect(countText("الْكِتَابُ صَدِيقٌ لا يمل، book 2026 — ok")).toEqual({ words: 7, chars: 34 });
  expect(countText("   ")).toEqual({ words: 0, chars: 0 });
});
