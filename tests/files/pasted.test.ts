import { expect, test } from "vitest";
import { pastedPaths } from "../../src/files/pasted";

test("copied paths become files; other text is ignored", () => {
  expect(pastedPaths('"C:\\Users\\me\\كتاب.pdf"\r\n"D:\\a b\\x.docx"')).toEqual(["C:\\Users\\me\\كتاب.pdf", "D:\\a b\\x.docx"]);
  expect(pastedPaths("/Users/me/Report.pdf")).toEqual(["/Users/me/Report.pdf"]);
  expect(pastedPaths("file:///Users/me/My%20Report.pdf")).toEqual(["/Users/me/My Report.pdf"]);
  expect(pastedPaths("\\\\server\\share\\a.pdf")).toEqual(["\\\\server\\share\\a.pdf"]);
  expect(pastedPaths("hello world")).toEqual([]);
  expect(pastedPaths("C:\\Users\\me\\folder\\")).toEqual([]);
  expect(pastedPaths("https://example.com/a.pdf")).toEqual([]);
});
