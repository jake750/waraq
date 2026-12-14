import { PDFDocument } from "pdf-lib";
import { openPdf } from "../../src/pdf/openPdf";
import { isProtected, protectPdf, unlockPdf } from "../../src/tools/protect";
import { pageText } from "../../src/text/search";
import { fx } from "../helpers";

const plain = async () => {
  const d = await PDFDocument.create();
  d.addPage([200, 200]);
  return d.save();
};

test("a protected copy asks for its password, and opens with it", async () => {
  const locked = await protectPdf(await plain(), "كلمة123");
  expect(await isProtected(locked)).toBe(true);
  await expect(openPdf(locked)).rejects.toBeTruthy();
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  expect((await getDocument({ data: locked.slice(), password: "كلمة123" }).promise).numPages).toBe(1);
});

test("the password comes off with the right password only", async () => {
  const locked = await protectPdf(await plain(), "secret");
  await expect(unlockPdf(locked, "wrong")).rejects.toMatchObject({ code: "wrong-password" });
  const open = await unlockPdf(locked, "secret");
  expect(await isProtected(open)).toBe(false);
  expect((await openPdf(open)).numPages).toBe(1);
});

test("short passwords and unprotected files are refused", async () => {
  await expect(protectPdf(await plain(), "abc")).rejects.toMatchObject({ code: "bad-input" });
  await expect(unlockPdf(await plain(), "x")).rejects.toMatchObject({ code: "not-protected" });
});

test("a real book keeps every page and its text through lock and unlock", async () => {
  const book = fx("arabic-book.pdf");
  const before = await openPdf(book.slice());
  const after = await openPdf(await unlockPdf(await protectPdf(book, "1234"), "1234"));
  expect(after.numPages).toBe(before.numPages);
  expect(await pageText(after, 0)).toBe(await pageText(before, 0));
});
