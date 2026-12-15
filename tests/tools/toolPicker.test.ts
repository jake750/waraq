import { describe, expect, it } from "vitest";
import { foldText, matchTool, pushRecentTool } from "../../src/tools/toolPicker";

describe("foldText", () => {
  it("drops Arabic marks and unifies the letters typed either way", () => {
    expect(foldText("إضافةٌ")).toBe("اضافه");
    expect(foldText("مستوى")).toBe("مستوي");
    expect(foldText("PDF")).toBe("pdf");
  });
});

describe("matchTool", () => {
  it("finds a tool by any word of its name or description", () => {
    expect(matchTool("دمج", "دمج PDF", "اجمع عدة ملفات في ملف واحد")).toBe(true);
    expect(matchTool("ملفات واحد", "دمج PDF", "اجمع عدة ملفات في ملف واحد")).toBe(true);
    expect(matchTool("اضافة", "إضافة أرقام", "")).toBe(true);
    expect(matchTool("merge", "Merge PDFs", "")).toBe(true);
  });
  it("needs every word", () => {
    expect(matchTool("دمج صور", "دمج PDF", "اجمع عدة ملفات")).toBe(false);
  });
  it("matches everything for an empty query", () => {
    expect(matchTool("  ", "x")).toBe(true);
  });
});

describe("pushRecentTool", () => {
  it("puts the tool first, once, and keeps the list short", () => {
    expect(pushRecentTool(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
    expect(pushRecentTool(["a", "b", "c"], "d")).toEqual(["d", "a", "b"]);
    expect(pushRecentTool([], "a")).toEqual(["a"]);
  });
});
