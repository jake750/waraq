import { palmIgnores, resetPalm } from "../../src/editor/palm";

test("fingers work until a pen is used, then only the pen and mouse do", () => {
  resetPalm();
  expect(palmIgnores("touch")).toBe(false);
  expect(palmIgnores("mouse")).toBe(false);
  expect(palmIgnores("pen")).toBe(false);
  expect(palmIgnores("touch")).toBe(true);
  expect(palmIgnores("mouse")).toBe(false);
});
