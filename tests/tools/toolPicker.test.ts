import { describe, expect, it } from "vitest";
import { foldText, matchTool, toolSub } from "../../src/tools/toolPicker";
import { dict } from "../../src/i18n";

const { en, ar } = dict;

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

describe("toolSub", () => {
  const tools = ["organize", "merge", "split", "compress", "numbers", "clean", "protect", "watermark", "headerFooter", "crop", "ocr", "layout", "replace", "images", "background", "compare", "grayscale", "repair", "outline", "scan", "sign", "a11y"];
  it("finds every tool's description in both languages", () => {
    for (const strings of [en, ar]) for (const tool of tools) expect(toolSub(strings, tool), tool).toMatch(/\S/);
    expect(toolSub(en, "merge")).toBe(en.toolMergeSub);
  });
  it("gives nothing for a name without a description", () => {
    expect(toolSub(en, "nope")).toBeUndefined();
  });
});
