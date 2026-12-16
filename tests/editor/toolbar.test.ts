import { beforeEach, describe, expect, it } from "vitest";
import { MORE_TOOLS, SIGN_TOOLS, SLOTS, loadSlots, remember, saveSlots, slotOf, slotPress, slotTool, type SlotMemory } from "../../src/editor/toolbar";
import { replaceCaretAt } from "../../src/editor/marks";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});

const last: SlotMemory = { markup: "highlight", pen: "ink", shape: "rect" };

describe("toolbar slots", () => {
  it("puts each folded tool in exactly one place", () => {
    const all = [...Object.values(SLOTS).flat(), ...SIGN_TOOLS, ...MORE_TOOLS];
    expect(new Set(all).size).toBe(all.length);
    expect(slotOf("strike")).toBe("markup");
    expect(slotOf("marker")).toBe("pen");
    expect(slotOf("measure")).toBe("shape");
    expect(slotOf("text")).toBeNull();
  });

  it("shows the tool in hand when it is the slot's, else the last one used there", () => {
    expect(slotTool("markup", "strike", last)).toBe("strike");
    expect(slotTool("markup", "ink", last)).toBe("highlight");
    expect(slotTool("shape", "select", { ...last, shape: "arrow" })).toBe("arrow");
  });

  it("picks the slot's tool on a press, and opens its menu when one of its tools is in hand", () => {
    expect(slotPress("pen", "select", { ...last, pen: "marker" })).toBe("marker");
    expect(slotPress("pen", "marker", last)).toBe("menu");
  });

  it("remembers a picked tool for its slot only, and keeps it between visits", () => {
    expect(remember(last, "text")).toBe(last);
    const m = remember(last, "underline");
    expect(m).toEqual({ ...last, markup: "underline" });
    saveSlots(m);
    expect(loadSlots()).toEqual(m);
  });

  it("falls back to each slot's first tool when what was saved is not one of its tools", () => {
    store.set("waraq.tool.editorSlots", JSON.stringify({ markup: "ink", pen: 3, shape: "polygon" }));
    expect(loadSlots()).toEqual({ markup: "highlight", pen: "ink", shape: "polygon" });
  });
});

describe("replaceCaretAt", () => {
  const rects = [
    { x: 100, y: 600, w: 200, h: 14 },
    { x: 120, y: 580, w: 80, h: 14 },
  ];
  it("points just after the struck words, under their last line: the left end for Arabic", () => {
    expect(replaceCaretAt({ rects, text: "الكلمة الأخيرة" })[0]).toBe(120);
    expect(replaceCaretAt({ rects, text: "last words" })[0]).toBe(200);
    expect(replaceCaretAt({ rects, text: "x" })[1]).toBeCloseTo(582.1);
  });
});
