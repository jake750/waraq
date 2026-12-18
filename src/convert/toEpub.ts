// An EPUB 3 book from converted (already sanitized) HTML: one chapter, a contents page built
// from its headings, pictures moved out of data: URLs into files of their own, right-to-left
// page order for Arabic text.
import JSZip from "jszip";
import { escapeHtml } from "./sanitize";
import { ARABIC_SCRIPT } from "../text/arabic";

const IMG_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg" };

/** The body as XHTML, with its pictures taken out (`images`) and ids on its headings. */
export function xhtmlBody(html: string): { xhtml: string; images: { name: string; type: string; bytes: Uint8Array }[]; heads: { id: string; text: string; level: number }[] } {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, "text/html");
  const images: { name: string; type: string; bytes: Uint8Array }[] = [];
  for (const img of Array.from(doc.querySelectorAll("img"))) {
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(img.getAttribute("src") ?? "");
    const ext = m && IMG_TYPES[m[1]];
    if (!m || !ext) {
      img.remove(); // no network pictures in a book
      continue;
    }
    const name = `images/img${images.length + 1}.${ext}`;
    images.push({ name, type: m[1], bytes: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) });
    img.setAttribute("src", name);
    if (!img.hasAttribute("alt")) img.setAttribute("alt", "");
  }
  const heads: { id: string; text: string; level: number }[] = [];
  for (const h of Array.from(doc.querySelectorAll("h1, h2, h3"))) {
    // One that links in the text point at stays.
    let id = h.getAttribute("id") || `h${heads.length + 1}`;
    while (doc.getElementById(id) && doc.getElementById(id) !== h) id += "x";
    h.setAttribute("id", id);
    heads.push({ id, text: (h.textContent ?? "").trim(), level: Number(h.tagName[1]) });
  }
  const ser = new XMLSerializer();
  const xhtml = Array.from(doc.body.childNodes)
    .map((n) => ser.serializeToString(n))
    .join("")
    // The serializer adds the XHTML namespace to each top element; the page declares it once.
    .replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, "");
  return { xhtml, images, heads: heads.filter((h) => h.text) };
}

const page = (title: string, lang: string, dir: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}" dir="${dir}">\n<head><meta charset="UTF-8"/><title>${escapeHtml(title)}</title><link rel="stylesheet" href="book.css"/></head>\n<body>\n${body}\n</body>\n</html>\n`;

const CSS = `body { line-height: 1.7; margin: 0 4%; }
h1, h2, h3 { line-height: 1.35; }
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; }
td, th { border: 1px solid #999; padding: 0.2em 0.5em; }
`;

/** The EPUB file of `title` and `body` (sanitized HTML), dated `now`. */
export async function htmlToEpub(title: string, body: string, now = new Date()): Promise<Uint8Array> {
  const { xhtml, images, heads } = xhtmlBody(body);
  const text = body.replace(/<[^>]+>/g, " ");
  const rtl = (text.match(new RegExp(ARABIC_SCRIPT.source, "g"))?.length ?? 0) > (text.match(/[A-Za-z]/g)?.length ?? 0);
  const [lang, dir] = rtl ? ["ar", "rtl"] : ["en", "ltr"];
  const id = `urn:uuid:${crypto.randomUUID()}`;
  const zip = new JSZip();
  // The first entry, stored and uncompressed, says what the zip is.
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n`,
  );
  const navItems = (heads.length ? heads : [{ id: "", text: title, level: 1 }])
    .map((h) => `<li><a href="book.xhtml${h.id ? "#" + h.id : ""}">${escapeHtml(h.text)}</a></li>`)
    .join("\n");
  zip.file("OEBPS/nav.xhtml", page(title, lang, dir, `<nav epub:type="toc" id="toc"><h1>${escapeHtml(title)}</h1><ol>\n${navItems}\n</ol></nav>`));
  zip.file("OEBPS/book.xhtml", page(title, lang, dir, xhtml));
  zip.file("OEBPS/book.css", CSS);
  for (const im of images) zip.file(`OEBPS/${im.name}`, im.bytes);
  const modified = now.toISOString().replace(/\.\d+Z$/, "Z");
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}" dir="${dir}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${id}</dc:identifier>
    <dc:title>${escapeHtml(title)}</dc:title>
    <dc:language>${lang}</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="book" href="book.xhtml" media-type="application/xhtml+xml"${/<math[\s>]/.test(xhtml) ? ' properties="mathml"' : ""}/>
    <item id="css" href="book.css" media-type="text/css"/>
${images.map((im, i) => `    <item id="img${i + 1}" href="${im.name}" media-type="${im.type}"/>`).join("\n")}
  </manifest>
  <spine page-progression-direction="${dir}">
    <itemref idref="book"/>
  </spine>
</package>
`,
  );
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/epub+zip" });
}
