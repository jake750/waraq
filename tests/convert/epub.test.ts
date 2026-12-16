// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { epubToHtml } from "../../src/convert/epub";

async function book(chapters: [string, string][], title = "كتاب") {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip");
  zip.file(
    "META-INF/container.xml",
    '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
  );
  const items = chapters.map(([href], i) => `<item id="c${i}" href="${href}" media-type="application/xhtml+xml"/>`).join("");
  // The spine lists the chapters in reverse, to check that its order (not the manifest's) wins.
  const spine = chapters.map((_, i) => `<itemref idref="c${chapters.length - 1 - i}"/>`).join("");
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>${title}</dc:title></metadata><manifest>${items}</manifest><spine>${spine}</spine></package>`,
  );
  for (const [href, body] of chapters) zip.file(`OEBPS/${href}`, `<html xmlns="http://www.w3.org/1999/xhtml"><body>${body}</body></html>`);
  return zip.generateAsync({ type: "uint8array" });
}

describe("epubToHtml", () => {
  it("joins the chapters in spine order and keeps the title", async () => {
    const r = await epubToHtml(await book([["a.xhtml", "<p>first</p>"], ["b.xhtml", "<p>second</p>"]]));
    expect(r.title).toBe("كتاب");
    expect(r.body.indexOf("second")).toBeLessThan(r.body.indexOf("first"));
  });
  it("refuses a zip that isn't an EPUB", async () => {
    const zip = new JSZip();
    zip.file("x.txt", "hi");
    await expect(epubToHtml(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow();
  });
});
