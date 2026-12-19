// An OpenDocument text file (.odt) from converted (already sanitized) HTML: headings, paragraphs
// with their direction, bold/italic/underline, links, lists, tables and pictures.
import JSZip from "jszip";
import { escapeHtml as esc } from "./sanitize";
import { ARABIC_SCRIPT } from "../text/arabic";
import { PAPER_MM } from "./fromHtml";
import type { PageSetup } from "../write/export";
import { readStops } from "../write/stops";
import { cssColor, cssPt, styleOf } from "./css";

const NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"',
].join(" ");

const IMG_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" };

/** Width and height in pixels from a PNG, GIF or JPEG header (null if unreadable). */
export function imageSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b[0] === 0x89 && b[1] === 0x50 && b.length > 24) return [v.getUint32(16), v.getUint32(20)];
  if (b[0] === 0x47 && b[1] === 0x49 && b.length > 10) return [v.getUint16(6, true), v.getUint16(8, true)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
      i += 2 + v.getUint16(i + 2);
    }
  }
  return null;
}

const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "TABLE", "BLOCKQUOTE", "PRE", "HR", "SECTION", "ARTICLE", "HEADER", "FOOTER", "FIGURE"]);
const rtlText = (s: string) => (s.match(new RegExp(ARABIC_SCRIPT.source, "g"))?.length ?? 0) > (s.match(/[A-Za-z]/g)?.length ?? 0);

/** The document's content as ODF, plus its pictures. */
export function odfBody(html: string): { xml: string; styles: string; pictures: { name: string; type: string; bytes: Uint8Array }[] } {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, "text/html");
  const pictures: { name: string; type: string; bytes: Uint8Array }[] = [];
  let tables = 0;
  // Styles of their own for what the fixed ones don't cover, one per different look.
  const made = new Map<string, string>();
  const styleFor = (family: "text" | "paragraph", parent: string, inner: string, page = "") => {
    const key = `style:family="${family}"${page ? ` style:master-page-name="${page}"` : ""}${parent ? ` style:parent-style-name="${parent}"` : ""}>${inner}`;
    let name = made.get(key);
    if (!name) made.set(key, (name = `W${made.size + 1}`));
    return name;
  };
  /** The look an inline element's style and tag give its words (null: none of its own). */
  const look = (el: Element): string | null => {
    const s = styleOf(el);
    const out: string[] = [];
    const color = cssColor(s.color);
    const bg = cssColor(s["background-color"]) ?? (el.tagName === "MARK" ? "#FFF2A8" : null);
    const size = cssPt(s["font-size"]);
    const face = el.tagName === "CODE" ? "Consolas" : s["font-family"]?.split(",")[0].replace(/["']/g, "").trim();
    if (color) out.push(`fo:color="${color}"`);
    if (bg) out.push(`fo:background-color="${bg}"`);
    if (size) out.push(`fo:font-size="${size}pt" style:font-size-complex="${size}pt"`);
    if (face) out.push(`fo:font-family="${esc(face)}" style:font-family-complex="${esc(face)}"`);
    if (["S", "DEL", "STRIKE"].includes(el.tagName)) out.push('style:text-line-through-style="solid"');
    if (el.tagName === "SUB") out.push('style:text-position="sub 58%"');
    if (el.tagName === "SUP") out.push('style:text-position="super 58%"');
    return out.length ? styleFor("text", "", `<style:text-properties ${out.join(" ")}/>`) : null;
  };
  const dirOf = (el: Element | null, text: string): "rtl" | "ltr" => {
    for (let e = el; e; e = e.parentElement) {
      const d = e.getAttribute("dir");
      if (d === "rtl" || d === "ltr") return d;
    }
    return rtlText(text) ? "rtl" : "ltr";
  };
  const picture = (img: Element): string => {
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(img.getAttribute("src") ?? "");
    const ext = m && IMG_TYPES[m[1]];
    if (!m || !ext) return "";
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const size = imageSize(bytes);
    if (!size) return "";
    const name = `Pictures/img${pictures.length + 1}.${ext}`;
    pictures.push({ name, type: m[1], bytes });
    // 96 px an inch, at most 16 cm wide (the text width of an A4 page), or the share of it set in the editor.
    const pct = Number(img.getAttribute("data-pct"));
    const k = pct > 0 ? (16 * Math.min(100, pct)) / 100 / ((size[0] / 96) * 2.54) : Math.min(1, 16 / ((size[0] / 96) * 2.54));
    const [w, h] = [((size[0] / 96) * 2.54 * k).toFixed(2), ((size[1] / 96) * 2.54 * k).toFixed(2)];
    return `<draw:frame draw:name="img${pictures.length}" text:anchor-type="as-char" svg:width="${w}cm" svg:height="${h}cm"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
  };
  /** A footnote at its mark; LibreOffice numbers it and keeps it at the foot of its page. */
  const note = (el: Element, n: string): string => {
    const text = (el.ownerDocument.querySelector(`section[data-footnotes] > p[data-note="${n}"]`)?.textContent ?? "").replace(/^\d+\s*/, "");
    return `<text:note text:id="ftn${n}" text:note-class="footnote"><text:note-citation>${n}</text:note-citation><text:note-body><text:p text:style-name="P${rtlText(text) ? "rtl" : "ltr"}">${esc(text)}</text:p></text:note-body></text:note>`;
  };
  const inline = (n: Node): string => {
    if (n.nodeType === 3) return esc((n.textContent ?? "").replace(/\s+/g, " "));
    if (n.nodeType !== 1) return "";
    const el = n as Element;
    const kids = () => Array.from(el.childNodes).map(inline).join("");
    switch (el.tagName) {
      case "BR":
        return el.parentElement?.hasAttribute("data-blank") ? "" : "<text:line-break/>";
      case "B":
      case "STRONG":
        return `<text:span text:style-name="Tb">${kids()}</text:span>`;
      case "I":
      case "EM":
        return `<text:span text:style-name="Ti">${kids()}</text:span>`;
      case "U":
        return `<text:span text:style-name="Tu">${kids()}</text:span>`;
      case "A": {
        const href = el.getAttribute("href") ?? "";
        const fn = el.getAttribute("data-fn");
        if (fn) return note(el, fn);
        if (el.id && !el.textContent) return `<text:bookmark text:name="${esc(el.id)}"/>`;
        return /^(https?:|mailto:|#[a-z]\w*$)/i.test(href) ? `<text:a xlink:type="simple" xlink:href="${esc(href)}">${kids()}</text:a>` : kids();
      }
      case "IMG":
        return picture(el);
      default: {
        if (el.hasAttribute("data-tab")) return "<text:tab/>";
        const style = look(el);
        return style ? `<text:span text:style-name="${style}">${kids()}</text:span>` : kids();
      }
    }
  };
  const para = (el: Element | null, content: string, text: string, tag = "p", level = 0) => {
    const d = dirOf(el, text);
    const s = el ? styleOf(el) : {};
    if (el?.id) content = `<text:bookmark text:name="${esc(el.id)}"/>${content}`;
    // What the line's own style says of its words.
    const face = s["font-family"]?.split(",")[0].replace(/["']/g, "").trim();
    const [color, size] = [cssColor(s.color), cssPt(s["font-size"]) ?? ({ title: 26, subtitle: 15, caption: 10 } as Record<string, number>)[el?.getAttribute("data-role") ?? ""] ?? null];
    const letters = [
      color ? `fo:color="${color}"` : "",
      size ? `fo:font-size="${size}pt" style:font-size-complex="${size}pt"` : "",
      face ? `fo:font-family="${esc(face)}" style:font-family-complex="${esc(face)}"` : "",
      s["font-weight"] ? `fo:font-weight="${s["font-weight"] === "400" ? "normal" : "bold"}" style:font-weight-complex="${s["font-weight"] === "400" ? "normal" : "bold"}"` : "",
      s["font-style"] ? `fo:font-style="${s["font-style"] === "italic" ? "italic" : "normal"}" style:font-style-complex="${s["font-style"] === "italic" ? "italic" : "normal"}"` : "",
    ].filter(Boolean);
    const [top, bottom] = [cssPt(s["margin-top"]), cssPt(s["margin-bottom"])];
    const side = s["text-align"];
    const indent = Number(el?.getAttribute("data-indent")) || 0;
    const props = [
      side && ["left", "right", "center", "justify"].includes(side) ? `fo:text-align="${side}"` : "",
      parseFloat(s["line-height"] ?? "") > 0 ? `fo:line-height="${Math.round(parseFloat(s["line-height"]) * 100)}%"` : "",
      indent ? `fo:margin-${d === "rtl" ? "right" : "left"}="${indent * 0.85}cm"` : "",
      Number(el?.getAttribute("data-indent-end")) ? `fo:margin-${d === "rtl" ? "left" : "right"}="${Number(el!.getAttribute("data-indent-end")) * 0.85}cm"` : "",
      parseFloat(s["text-indent"] ?? "") ? `fo:text-indent="${parseFloat(s["text-indent"]) * 0.42}cm"` : "",
      el?.hasAttribute("data-keep") ? `fo:keep-with-next="always"` : "",
      el?.hasAttribute("data-new-page") ? `fo:break-before="page"` : "",
      top !== null ? `fo:margin-top="${top}pt"` : "",
      bottom !== null ? `fo:margin-bottom="${bottom}pt"` : "",
    ].filter(Boolean);
    const stops = readStops(el?.getAttribute("data-stops"));
    const tabs = stops.length ? `<style:tab-stops>${stops.map((x) => `<style:tab-stop style:position="${((x.at * 2.54) / 96).toFixed(2)}cm" style:type="${{ s: "left", c: "center", e: "right", d: "char" }[x.kind]}"${x.kind === "d" ? ' style:char="."' : ""}/>`).join("")}</style:tab-stops>` : "";
    if (props.length || letters.length || tabs) {
      const own = styleFor("paragraph", tag === "h" ? `Heading_20_${level}` : "Standard", `<style:paragraph-properties style:writing-mode="${d === "rtl" ? "rl-tb" : "lr-tb"}" ${props.join(" ")}>${tabs}</style:paragraph-properties>${letters.length ? `<style:text-properties ${letters.join(" ")}/>` : ""}`);
      return tag === "h" ? `<text:h text:style-name="${own}" text:outline-level="${level}">${content}</text:h>` : `<text:p text:style-name="${own}">${content}</text:p>`;
    }
    return tag === "h"
      ? `<text:h text:style-name="H${level}${d}" text:outline-level="${level}">${content}</text:h>`
      : `<text:p text:style-name="P${d}">${content}</text:p>`;
  };
  /** Children of `el` as blocks; runs of loose inline content become paragraphs. */
  const blocks = (el: Element): string => {
    let out = "";
    let run: Node[] = [];
    const flush = () => {
      const text = run.map((n) => n.textContent ?? "").join("");
      const content = run.map(inline).join("");
      if (text.trim() || content.includes("<draw:frame")) out += para(el, content.trim(), text);
      run = [];
    };
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 1 && BLOCKS.has((n as Element).tagName)) {
        flush();
        out += block(n as Element);
      } else run.push(n);
    }
    flush();
    return out;
  };
  /** A hair-high line that starts pages of this shape. */
  const turn = (page: string) => `<text:p text:style-name="${styleFor("paragraph", "Standard", '<style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:line-height="0.02cm" text:number-lines="false"/><style:text-properties fo:font-size="1pt" style:font-size-complex="1pt"/>', page)}"/>`;
  const block = (el: Element): string => {
    if (el.hasAttribute("data-turned")) return turn("Turned") + blocks(el) + (el.nextElementSibling && !el.nextElementSibling.hasAttribute("data-turned") ? turn("Standard") : "");
    const text = el.textContent ?? "";
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) return para(el, Array.from(el.childNodes).map(inline).join("").trim(), text, "h", Math.min(3, Number(tag[1])));
    if (tag === "P") return para(el, Array.from(el.childNodes).map(inline).join("").trim(), text);
    if (tag === "PRE") return para(el, (el.textContent ?? "").split("\n").map(esc).join("<text:line-break/>"), text);
    if (el.hasAttribute("data-footnotes")) return "";
    if (el.hasAttribute("data-page-break")) return `<text:p text:style-name="${styleFor("paragraph", "Standard", '<style:paragraph-properties fo:break-after="page"/>')}"/>`;
    if (tag === "HR") return '<text:p text:style-name="Pltr"/>';
    if (tag === "UL" || tag === "OL")
      return (
        `<text:list text:style-name="${tag === "OL" ? "Lnum" : "Lbul"}">` +
        Array.from(el.children)
          .filter((li) => li.tagName === "LI")
          .map((li) => `<text:list-item>${blocks(li) || '<text:p text:style-name="Pltr"/>'}</text:list-item>`)
          .join("") +
        "</text:list>"
      );
    if (tag === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr")).filter((r) => r.closest("table") === el);
      const cols = Math.max(1, ...rows.map((r) => Array.from(r.children).filter((c) => c.tagName === "TD" || c.tagName === "TH").length));
      tables++;
      return (
        `<table:table table:name="Table${tables}" table:style-name="${dirOf(el, el.textContent ?? "") === "rtl" ? "TblR" : "Tbl"}"><table:table-column table:number-columns-repeated="${cols}"/>` +
        rows
          .map((r) => {
            const cells = Array.from(r.children).filter((c) => c.tagName === "TD" || c.tagName === "TH");
            const pad = cols - cells.length;
            return (
              "<table:table-row>" +
              cells.map((c) => `<table:table-cell table:style-name="Cell" office:value-type="string">${blocks(c) || '<text:p text:style-name="Pltr"/>'}</table:table-cell>`).join("") +
              (pad > 0 ? `<table:table-cell table:number-columns-repeated="${pad}"/>` : "") +
              "</table:table-row>"
            );
          })
          .join("") +
        "</table:table>"
      );
    }
    return blocks(el);
  };
  const xml = blocks(doc.body);
  const styles = [...made].map(([key, name]) => `<style:style style:name="${name}" ${key}</style:style>`).join("");
  return { xml, styles, pictures };
}

const SIZES = ["20pt", "16pt", "13pt"];
const AUTO_STYLES =
  ["rtl", "ltr"]
    .map((d) => {
      const pp = `<style:paragraph-properties style:writing-mode="${d === "rtl" ? "rl-tb" : "lr-tb"}" fo:text-align="start"/>`;
      return (
        `<style:style style:name="P${d}" style:family="paragraph" style:parent-style-name="Standard">${pp}</style:style>` +
        [1, 2, 3].map((l) => `<style:style style:name="H${l}${d}" style:family="paragraph" style:parent-style-name="Heading_20_${l}">${pp}</style:style>`).join("")
      );
    })
    .join("") +
  `<style:style style:name="Tb" style:family="text"><style:text-properties fo:font-weight="bold" style:font-weight-complex="bold"/></style:style>` +
  `<style:style style:name="Ti" style:family="text"><style:text-properties fo:font-style="italic" style:font-style-complex="italic"/></style:style>` +
  `<style:style style:name="Tu" style:family="text"><style:text-properties style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>` +
  `<style:style style:name="Tbl" style:family="table"><style:table-properties style:width="16cm" table:align="margins"/></style:style>` +
  `<style:style style:name="TblR" style:family="table"><style:table-properties style:width="16cm" table:align="margins" style:writing-mode="rl-tb"/></style:style>` +
  `<style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #999999"/></style:style>` +
  `<text:list-style style:name="Lbul">${[1, 2, 3]
    .map((l) => `<text:list-level-style-bullet text:level="${l}" text:bullet-char="•"><style:list-level-properties text:space-before="${(l - 1) * 0.6 + 0.6}cm" text:min-label-width="0.6cm"/></text:list-level-style-bullet>`)
    .join("")}</text:list-style>` +
  `<text:list-style style:name="Lnum">${[1, 2, 3]
    .map((l) => `<text:list-level-style-number text:level="${l}" style:num-format="1" style:num-suffix="."><style:list-level-properties text:space-before="${(l - 1) * 0.6 + 0.6}cm" text:min-label-width="0.6cm"/></text:list-level-style-number>`)
    .join("")}</text:list-style>`;

type OdtSetup = Pick<PageSetup, "size" | "landscape" | "margins" | "lineNumbers">;
const pageLayout = (name: string, s: OdtSetup | undefined, turned: boolean) => {
  const [a, b] = s ? PAPER_MM[s.size] : [210, 297];
  const land = !!s?.landscape !== turned;
  const [top, right, bottom, left] = s?.margins ?? [20, 25, 20, 25];
  return `<style:page-layout style:name="${name}"><style:page-layout-properties fo:page-width="${(land ? b : a) / 10}cm" fo:page-height="${(land ? a : b) / 10}cm" style:print-orientation="${land ? "landscape" : "portrait"}" fo:margin-top="${top / 10}cm" fo:margin-bottom="${bottom / 10}cm" fo:margin-left="${left / 10}cm" fo:margin-right="${right / 10}cm"/></style:page-layout>`;
};
const stylesXml = (setup?: OdtSetup) => `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS} office:version="1.3"><office:styles>
<style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.2cm" fo:line-height="140%"/><style:text-properties fo:font-size="12pt" style:font-size-complex="13pt"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph" style:class="text"/>
${SIZES.map((s, i) => `<style:style style:name="Heading_20_${i + 1}" style:display-name="Heading ${i + 1}" style:family="paragraph" style:parent-style-name="Standard" style:class="text" style:default-outline-level="${i + 1}"><style:paragraph-properties fo:margin-top="0.4cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="${s}" fo:font-weight="bold" style:font-size-complex="${s}" style:font-weight-complex="bold"/></style:style>`).join("\n")}
${setup?.lineNumbers ? `<text:linenumbering-configuration text:number-lines="true" text:offset="0.4cm" style:num-format="1" text:number-position="left" text:increment="1" text:count-empty-lines="true"${setup.lineNumbers === "page" ? ' text:restart-on-page="true"' : ""}/>` : ""}
</office:styles>
<office:automatic-styles>${pageLayout("pm1", setup, false)}${pageLayout("pm2", setup, true)}</office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/><style:master-page style:name="Turned" style:page-layout-name="pm2"/></office:master-styles>
</office:document-styles>
`;

/** The ODT file of `title` and `body` (sanitized HTML). */
export async function htmlToOdt(title: string, body: string, setup?: OdtSetup): Promise<Uint8Array> {
  const { xml, styles, pictures } = odfBody(body);
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  zip.file(
    "content.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-content ${NS} office:version="1.3"><office:automatic-styles>${AUTO_STYLES}${styles}</office:automatic-styles><office:body><office:text>${xml || '<text:p text:style-name="Pltr"/>'}</office:text></office:body></office:document-content>\n`,
  );
  zip.file("styles.xml", stylesXml(setup));
  zip.file(
    "meta.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"><office:meta><dc:title>${esc(title)}</dc:title></office:meta></office:document-meta>\n`,
  );
  for (const p of pictures) zip.file(p.name, p.bytes);
  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
 <manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>
 <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
 <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
 <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
${pictures.map((p) => ` <manifest:file-entry manifest:full-path="${p.name}" manifest:media-type="${p.type}"/>`).join("\n")}
</manifest:manifest>
`,
  );
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.oasis.opendocument.text" });
}
