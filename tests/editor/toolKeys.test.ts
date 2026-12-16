import { describe, expect, it } from "vitest";
import { TOOL_KEYS, toolForKey, toolTitle } from "../../src/editor/toolKeys";

const none = { ctrl: false, meta: false, alt: false };

describe("toolForKey", () => {
  it("picks a tool by key position", () => {
    expect(toolForKey("KeyP", none)).toBe("ink");
    expect(toolForKey("KeyT", none)).toBe("text");
    expect(toolForKey("KeyV", none)).toBe("select");
  });
  it("ignores modified presses and keys without a tool", () => {
    expect(toolForKey("KeyS", { ...none, ctrl: true })).toBeNull();
    expect(toolForKey("KeyZ", none)).toBeNull();
    expect(toolForKey("Digit1", none)).toBeNull();
  });
  it("gives every letter to one tool only", () => {
    const letters = Object.values(TOOL_KEYS);
    expect(new Set(letters).size).toBe(letters.length);
  });
});

describe("toolTitle", () => {
  it("adds the key to the tooltip when there is one", () => {
    expect(toolTitle("Pen", "ink")).toBe("Pen (P)");
    expect(toolTitle("Cloud", "cloud")).toBe("Cloud");
  });
});
