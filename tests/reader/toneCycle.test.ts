import { nextTone } from "../../src/reader/toneCycle";

test("a tap steps day → night → sepia → day", () => {
  expect(nextTone("day")).toBe("night");
  expect(nextTone("night")).toBe("sepia");
  expect(nextTone("sepia")).toBe("day");
});
