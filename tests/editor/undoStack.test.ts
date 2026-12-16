import { expect, test } from "vitest";
import { UndoStack } from "../../src/editor/undoStack";

test("undo gives back the newest first and forgets the oldest past the cap", () => {
  const s = new UndoStack<number>(3);
  [1, 2, 3, 4].forEach((n) => s.push(n));
  expect(s.size).toBe(3);
  expect(s.pop()).toBe(4);
  expect(s.pop()).toBe(3);
  expect(s.pop()).toBe(2);
  expect(s.pop()).toBeUndefined();
  s.push(9);
  s.clear();
  expect(s.size).toBe(0);
});
