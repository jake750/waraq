import { describe, expect, it } from "vitest";
import { pushRecent } from "../../src/files/mru";

describe("pushRecent", () => {
  it("puts the item first, once, and keeps the list short", () => {
    expect(pushRecent(["a", "b", "c"], "b", 3)).toEqual(["b", "a", "c"]);
    expect(pushRecent(["a", "b", "c"], "d", 3)).toEqual(["d", "a", "b"]);
    expect(pushRecent([], "a", 3)).toEqual(["a"]);
    expect(pushRecent([1, 2], 3, 1)).toEqual([3]);
  });
});
