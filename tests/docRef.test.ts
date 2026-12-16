import { docName, displayName, folderOf, suffixName } from "../src/files/docRef";

test("a path keeps its file name", () => {
  expect(displayName({ kind: "path", path: String.raw`C:\كتب\ملف.pdf` }, "Some Title")).toBe("ملف.pdf");
});

test("a content URI that names the file keeps that name", () => {
  const uri = "content://com.android.externalstorage.documents/document/primary%3ADownload%2Farabic-book.pdf";
  expect(displayName({ kind: "uri", uri }, "Title")).toBe("arabic-book.pdf");
});

test("an opaque content URI falls back to the PDF title", () => {
  const uri = "content://com.android.providers.media.documents/document/document%3A1000000070";
  expect(displayName({ kind: "uri", uri }, "  كتاب الورق  ")).toBe("كتاب الورق");
});

test("an opaque content URI without a title gets a generic name", () => {
  const uri = "content://com.android.providers.media.documents/document/document%3A1000000070";
  expect(displayName({ kind: "uri", uri }, "")).toBe("Document.pdf");
});

test("saving an edited copy again does not stack suffixes", () => {
  expect(suffixName("report.pdf", "edited")).toBe("report (edited).pdf");
  expect(suffixName("report (edited).pdf", "edited")).toBe("report (edited).pdf");
  expect(suffixName("report (edited).pdf", "compressed")).toBe("report (edited) (compressed).pdf");
});

test("a file at the root of a drive saves to that root, not to the drive's current folder", () => {
  expect(folderOf({ kind: "path", path: String.raw`C:\a.pdf` })).toBe("C:\\");
  expect(folderOf({ kind: "path", path: "/a.pdf" })).toBe("/");
  expect(folderOf({ kind: "path", path: String.raw`D:\كتب\ملف.pdf` })).toBe(String.raw`D:\كتب`);
  expect(folderOf({ kind: "path", path: "/Users/me/a.pdf" })).toBe("/Users/me");
  expect(folderOf({ kind: "path", path: "a.pdf" })).toBe("");
  expect(folderOf({ kind: "uri", uri: "content://x/document/a.pdf" })).toBe("");
});

test("a desktop file name is never percent-decoded or cut at a colon", () => {
  expect(docName({ kind: "path", path: String.raw`C:\x\a%20b.pdf` })).toBe("a%20b.pdf");
  expect(docName({ kind: "path", path: "/x/a:b.pdf" })).toBe("a:b.pdf");
  expect(docName({ kind: "uri", uri: "content://x/document/primary%3Aa%20b.pdf" })).toBe("a b.pdf");
});

test("output names follow the app's language", async () => {
  const { setSuffixLanguage, localSuffix } = await import("../src/files/docRef");
  setSuffixLanguage({ merged: "مدمج" }, (n) => `جزء ${n}`);
  try {
    expect(suffixName("تقرير.pdf", "merged")).toBe("تقرير (مدمج).pdf");
    expect(localSuffix("part 3")).toBe("جزء 3");
    expect(localSuffix("A4")).toBe("A4");
    // Saving again with the same word doesn't stack it.
    expect(suffixName("تقرير (مدمج).pdf", "merged")).toBe("تقرير (مدمج).pdf");
  } finally {
    setSuffixLanguage({}, (n) => `part ${n}`);
  }
});
