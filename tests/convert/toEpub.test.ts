// @vitest-environment happy-dom
import JSZip from "jszip";
import { htmlToEpub, xhtmlBody } from "../../src/convert/toEpub";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("the body becomes XHTML: closed tags, headings with ids, pictures as files", () => {
  const { xhtml, images, heads } = xhtmlBody(`<h1>الفصل</h1><p>سطر<br>ثان</p><img src="data:image/png;base64,${PNG}"><img src="https://x.org/a.png">`);
  expect(xhtml).toContain("<br />");
  expect(xhtml).toContain('<h1 id="h1">الفصل</h1>');
  expect(xhtml).toContain('src="images/img1.png"');
  expect(xhtml).not.toContain("x.org");
  expect(images).toHaveLength(1);
  expect(heads).toEqual([{ id: "h1", text: "الفصل", level: 1 }]);
});

test("an EPUB with its mimetype first, a contents page, and right-to-left order for Arabic", async () => {
  const bytes = await htmlToEpub("كتاب", "<h1>مقدمة</h1><p>نص عربي طويل</p>", new Date("2026-12-15T00:00:00Z"));
  expect(new TextDecoder().decode(bytes.slice(30, 58))).toBe("mimetypeapplication/epub+zip");
  const zip = await JSZip.loadAsync(bytes);
  const opf = await zip.file("OEBPS/content.opf")!.async("string");
  expect(opf).toContain('page-progression-direction="rtl"');
  expect(opf).toContain("<dc:title>كتاب</dc:title>");
  expect(opf).toContain("2026-12-15T00:00:00Z");
  expect(await zip.file("OEBPS/nav.xhtml")!.async("string")).toContain('href="book.xhtml#h1">مقدمة');
  const book = await zip.file("OEBPS/book.xhtml")!.async("string");
  expect(new DOMParser().parseFromString(book, "application/xml").querySelector("parsererror")).toBeNull();
});

test("the app's own EPUB reader opens the book it wrote", async () => {
  const { toHtml } = await import("../../src/convert/toHtml");
  const bytes = await htmlToEpub("Book", "<h1>One</h1><p>First paragraph.</p>");
  const { body } = await toHtml(bytes, "epub");
  expect(body).toContain("First paragraph.");
});
