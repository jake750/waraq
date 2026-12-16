// @vitest-environment happy-dom
import { pinchFactor } from "../../src/editor/EditorScreen";

test("a pinch scales the editor's pages with the fingers, within the zoom limits", () => {
  expect(pinchFactor(1, 200, 100)).toBe(2); // fingers twice as far apart
  expect(pinchFactor(2, 50, 100)).toBe(0.5); // half as far: back to 1
  expect(pinchFactor(1, 10, 100)).toBe(0.5); // never below 50%
  expect(pinchFactor(4, 400, 100)).toBe(1.25); // never above 500%
});
