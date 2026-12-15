// @vitest-environment happy-dom
import JSZip from "jszip";
import { htmlToOdt, imageSize, odfBody } from "../../src/convert/toOdt";
import { toHtml } from "../../src/convert/toHtml";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const html = `<h1>العنوان</h1><p dir="rtl">فقرة <b>عريضة</b> و<i>مائلة</i></p><p>English <a href="https://example.org">link</a></p>
<ul><li>one</li><li>two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td></tr></table><p><img src="data:image/png;base64,${PNG}"></p>`;

test("headings, paragraph direction, styles, links, lists, tables and pictures", () => {
  const { xml, pictures } = odfBody(html);
  expect(xml).toContain('<text:h text:style-name="H1rtl" text:outline-level="1">العنوان</text:h>');
  expect(xml).toContain('<text:span text:style-name="Tb">عريضة</text:span>');
  expect(xml).toContain('xlink:href="https://example.org"');
  expect(xml).toContain('<text:list text:style-name="Lbul">');
  expect(xml).toContain('table:number-columns-repeated="2"');
  expect(pictures).toHaveLength(1);
  expect(imageSize(pictures[0].bytes)).toEqual([1, 1]);
});

test("an ODT with its mimetype first that the app's own reader opens", async () => {
  const bytes = await htmlToOdt("Doc", html);
  expect(new TextDecoder().decode(bytes.slice(30, 77))).toBe("mimetypeapplication/vnd.oasis.opendocument.text");
  const zip = await JSZip.loadAsync(bytes);
  const content = await zip.file("content.xml")!.async("string");
  expect(new DOMParser().parseFromString(content, "application/xml").querySelector("parsererror")).toBeNull();
  const { body } = await toHtml(bytes, "odt");
  for (const s of ["العنوان", "عريضة", "English", "two", "1"]) expect(body).toContain(s);
});
