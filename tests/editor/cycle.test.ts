import { expect, test } from "vitest";
import { cycleMark } from "../../src/editor/cycle";

test("Tab walks the page's marks and wraps around", () => {
  const ids = ["a", "b", "c"];
  expect(cycleMark(ids, null, 1)).toBe("a");
  expect(cycleMark(ids, null, -1)).toBe("c");
  expect(cycleMark(ids, "a", 1)).toBe("b");
  expect(cycleMark(ids, "c", 1)).toBe("a");
  expect(cycleMark(ids, "a", -1)).toBe("c");
  expect(cycleMark(ids, "gone", 1)).toBe("a");
  expect(cycleMark([], "a", 1)).toBeNull();
});
