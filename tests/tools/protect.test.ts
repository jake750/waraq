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

test("a limited copy opens without a password and carries the limits", async () => {
  const limited = await protectPdf(await plain(), "owner1", { print: true, copy: false, edit: false });
  expect(await isProtected(limited)).toBe(true);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: limited.slice() }).promise;
  expect(doc.numPages).toBe(1);
  const perms = await doc.getPermissions();
  // pdf.js lists what is allowed: printing (4 and 2048), not copying (16).
  expect(perms).toContain(4);
  expect(perms).not.toContain(16);
  expect((await unlockPdf(limited, "owner1")).length).toBeGreaterThan(0);
});

test("password strength is a rough hint from length and mix", async () => {
  const { passwordStrength } = await import("../../src/tools/protect");
  expect(passwordStrength("1234")).toBe("weak");
  expect(passwordStrength("aaaaaaaaaa")).toBe("weak");
  expect(passwordStrength("12345678abc")).toBe("weak");
  expect(passwordStrength("garden42")).toBe("fair");
  expect(passwordStrength("Garden-42-sky")).toBe("strong");
  expect(passwordStrength("حديقة الياسمين بعد المطر")).toBe("strong");
});

import { suggestPassword } from "../../src/tools/protect";

test("a suggested password is four groups of five easy-to-read letters", () => {
  const pw = suggestPassword();
  expect(pw).toMatch(/^[a-zA-Z2-9]{5}(-[a-zA-Z2-9]{5}){3}$/);
  expect(pw).not.toMatch(/[01OIlS5]/);
  expect(suggestPassword()).not.toBe(pw);
});
