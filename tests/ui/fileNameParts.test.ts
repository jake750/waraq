import { fileNameParts } from "../../src/ui/fileNameParts";

test("an Arabic name splits from its extension and reads right to left", () => {
  expect(fileNameParts("كتاب_الورق.pdf")).toEqual({ base: "كتاب_الورق", ext: ".pdf", rtl: true });
});

test("a Latin name reads left to right; its first letter decides, not later ones", () => {
  expect(fileNameParts("Notes كتاب.docx")).toEqual({ base: "Notes كتاب", ext: ".docx", rtl: false });
  expect(fileNameParts("2024 تقرير.pdf").rtl).toBe(true);
});

test("a name with no extension keeps everything", () => {
  expect(fileNameParts("README")).toEqual({ base: "README", ext: "", rtl: false });
});
