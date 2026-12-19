import { expect, test } from "vitest";
import { cssPaper, PAPER_MM, PAPERS } from "../../src/convert/paper";
import { htmlDocument } from "../../src/convert/fromHtml";
import { cleanSetup, defaultSetup, keepDefaultSetup } from "../../src/docs/docs";
import { DEFAULT_SETUP } from "../../src/write/export";

test("a paper is named in CSS when CSS knows it, and measured when it does not", () => {
  expect(cssPaper("A4", false)).toBe("A4 portrait");
  expect(cssPaper("Letter", true)).toBe("Letter landscape");
  expect(cssPaper("Tabloid", false)).toBe("279.4mm 431.8mm");
  expect(cssPaper("A3", true)).toBe("420mm 297mm");
  expect(PAPER_MM.A3).toEqual([297, 420]);
  expect(PAPERS.every((p) => PAPER_MM[p][0] < PAPER_MM[p][1])).toBe(true);
  expect(htmlDocument("t", "", { size: "Folio", landscape: false, marginMm: 10 })).toContain("@page { size: 215.9mm 330.2mm; margin: 10mm; }");
});

test("a document keeps its page mode, and odd values are dropped", () => {
  expect(cleanSetup({ pageless: true, width: "wide", size: "B5" })).toMatchObject({ pageless: true, width: "wide", size: "B5" });
  expect(cleanSetup({ width: "huge" as never }).width).toBeUndefined();
  // One saved before there were modes says nothing: it follows the old "Show pages" choice.
  expect("pageless" in cleanSetup({ size: "A4" })).toBe(false);
});

test("the writer's own default page starts new documents, without this one's texts", () => {
  const kept = new Map<string, string>();
  globalThis.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } as unknown as Storage;
  expect(defaultSetup()).toEqual(DEFAULT_SETUP);
  keepDefaultSetup({ ...DEFAULT_SETUP, size: "A5", margins: [10, 12, 14, 16], header: "Mine", pageless: true, width: "narrow" });
  expect(defaultSetup()).toMatchObject({ size: "A5", margins: [10, 12, 14, 16], header: "", pageless: true, width: "narrow" });
  kept.set("waraq.tool.docSetup", JSON.stringify({ json: "{" }));
  expect(defaultSetup()).toEqual(DEFAULT_SETUP);
});
