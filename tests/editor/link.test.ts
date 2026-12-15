// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { linkText, parseLinkTarget, type Mark } from "../../src/editor/marks";
import { writeMarks, type EditorFonts } from "../../src/editor/write";
import { importAnnots } from "../../src/editor/annots";

const woff = (s: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-${s}-400-normal.woff`));
const fonts: EditorFonts = { arabic: woff("arabic"), latin: woff("latin") };

test("a link target is a page in range or a safe address", () => {
  expect(parseLinkTarget("3", 5)).toEqual({ page: 2 });
  expect(parseLinkTarget("9", 5)).toBeNull();
  expect(parseLinkTarget("0", 5)).toBeNull();
  expect(parseLinkTarget("https://example.org/a?b=1", 5)).toEqual({ url: "https://example.org/a?b=1" });
  expect(parseLinkTarget("example.org/docs", 5)).toEqual({ url: "https://example.org/docs" });
  expect(parseLinkTarget("me@example.org", 5)).toEqual({ url: "mailto:me@example.org" });
  expect(parseLinkTarget("javascript:alert(1)", 5)).toBeNull();
  expect(parseLinkTarget("file:///c:/x", 5)).toBeNull();
  expect(parseLinkTarget("two words", 5)).toBeNull();
  expect(linkText({ page: 2 })).toBe("3");
});

test("links are written as Link annotations (kept when flattening), unset ones are dropped", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 800]);
  pdf.addPage([600, 800]);
  const base = { kind: "rect", color: [0, 0, 1], width: 1, dash: true } as const;
  const marks: Mark[] = [
    { ...base, id: "a", page: 0, a: [100, 100], b: [50, 140], color: [0, 0, 1], link: { url: "https://example.org" } },
    { ...base, id: "b", page: 0, a: [200, 200], b: [260, 230], color: [0, 0, 1], link: { page: 1 } },
    { ...base, id: "c", page: 0, a: [300, 300], b: [360, 330], color: [0, 0, 1], link: { url: "" } },
  ];
  const out = await writeMarks(await pdf.save(), marks, fonts, { flatten: true });
  const back = await PDFDocument.load(out);
  const annots = back.getPage(0).node.Annots()!;
  const dicts = annots.asArray().map((r) => back.context.lookup(r) as PDFDict);
  expect(dicts).toHaveLength(2);
  expect(dicts.every((d) => d.get(PDFName.of("Subtype")) === PDFName.of("Link"))).toBe(true);
  const rect = (dicts[0].get(PDFName.of("Rect")) as PDFArray).asArray().map(String);
  expect(rect).toEqual(["50", "100", "100", "140"]);
  const uri = (dicts[0].get(PDFName.of("A")) as PDFDict).get(PDFName.of("URI")) as PDFString;
  expect(uri.decodeText()).toBe("https://example.org");
  const dest = dicts[1].get(PDFName.of("Dest")) as PDFArray;
  expect(dest.get(0)).toBe(back.getPage(1).ref);
  // Opening the saved file in the editor again leaves the links in the file, untouched.
  const again = await importAnnots(out);
  expect(again.marks).toEqual([]);
  const kept = await PDFDocument.load(again.bytes);
  expect(kept.getPage(0).node.Annots()?.size()).toBe(2);
});
