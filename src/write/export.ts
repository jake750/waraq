// A note or a document out of Waraq, as PDF, Word, ODT, EPUB, HTML, Markdown, text or one long
// picture. Everything goes through the same writers the converter uses; the stored HTML is first
// turned into plain elements they all know (to-dos, recordings, the contents list).

import { letterDir } from "../text/side";
import type { PageOpts } from "../convert/fromHtml";
import type { DocxSetup } from "../convert/toDocx";
import { safeLink, sanitizeFragment } from "../convert/sanitize";

export type OutFmt = "pdf" | "docx" | "odt" | "txt" | "md" | "html" | "epub" | "png";
export const OUT_FMTS: OutFmt[] = ["pdf", "docx", "odt", "txt", "md", "html", "epub", "png"];
export const OUT_MIME: Record<OutFmt, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  txt: "text/plain",
  md: "text/markdown",
  html: "text/html",
  epub: "application/epub+zip",
  png: "image/png",
};

export type PageSetup = {
  size: PageOpts["size"];
  landscape: boolean;
  /** top, right, bottom, left, in millimetres. */
  margins: [number, number, number, number];
  header: string;
  footer: string;
  numbers: "none" | "center" | "end";
  /** No header, footer or number on the first page (a cover). */
  skipFirst: boolean;
  color: string | null;
  watermark: string;
  columns: 1 | 2 | 3;
  font: string;
  sizePt: number;
  lineHeight: number;
};
export const DEFAULT_SETUP: PageSetup = {
  size: "A4",
  landscape: false,
  margins: [20, 20, 20, 20],
  header: "",
  footer: "",
  numbers: "none",
  skipFirst: false,
  color: null,
  watermark: "",
  columns: 1,
  font: "IBM Plex Sans Arabic",
  sizePt: 12,
  lineHeight: 1.6,
};

/** The editor's HTML as plain elements any writer (or browser) understands. */
export function exportBody(html: string): string {
  const root = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
  const doc = root.ownerDocument;
  // To-dos: a box and the words, one paragraph each, nested ones further in.
  const tasks = (ul: Element, depth: number): Node[] =>
    [...ul.children].flatMap((li) => {
      const done = li.getAttribute("data-checked") === "true";
      const box = li.querySelector(":scope > div") ?? li;
      const out: Node[] = [];
      for (const c of [...box.children]) {
        if (c.matches('ul[data-type="taskList"]')) {
          out.push(...tasks(c, depth + 1));
          continue;
        }
        const el = c as HTMLElement;
        if (!out.length) {
          const inner = doc.createElement(done ? "s" : "span");
          inner.append(...el.childNodes);
          el.append(done ? "☑ " : "☐ ", inner);
          el.setAttribute("data-task", "");
        }
        if (depth) el.setAttribute("data-indent", String(depth));
        if (depth) el.style.marginInlineStart = `${depth * 2}em`;
        out.push(el);
      }
      return out;
    });
  for (const ul of [...root.querySelectorAll('ul[data-type="taskList"]')]) {
    if (ul.parentElement?.closest('ul[data-type="taskList"]') || !ul.isConnected) continue;
    ul.replaceWith(...tasks(ul, 0));
  }
  for (const a of root.querySelectorAll("div[data-audio]")) {
    const p = doc.createElement("p");
    p.textContent = `[${a.textContent}]`;
    a.replaceWith(p);
  }
  for (const toc of root.querySelectorAll("div[data-toc]")) {
    const heads = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => h.textContent?.trim());
    const title = doc.createElement("p");
    title.append(Object.assign(doc.createElement("strong"), { textContent: toc.getAttribute("data-title") }));
    const rows = heads.map((h, i) => {
      h.id ||= `h${i + 1}`;
      const p = doc.createElement("p");
      const depth = Number(h.tagName[1]) - 1;
      if (depth) p.setAttribute("data-indent", String(depth));
      p.setAttribute("style", `margin: 0 0 4pt; margin-inline-start: ${depth * 2}em`);
      const a = doc.createElement("a");
      a.href = `#${h.id}`;
      a.textContent = h.textContent;
      p.append(a);
      return p;
    });
    toc.replaceWith(title, ...rows);
  }
  root.querySelectorAll("span[data-comment]").forEach((s) => s.replaceWith(...s.childNodes));
  root.querySelectorAll("img[data-ink]").forEach((i) => i.removeAttribute("data-ink"));
  root.querySelectorAll("a[href]").forEach((a) => safeLink(a.getAttribute("href")!) || a.removeAttribute("href"));
  // `dir="auto"` does not look into blocks that have their own, so lists and tables say it outright.
  root.querySelectorAll("ul,ol,table").forEach((e) => {
    const d = letterDir(e.textContent ?? "");
    if (d && !/^(rtl|ltr)$/.test(e.getAttribute("dir") ?? "")) e.setAttribute("dir", d);
  });
  root.querySelectorAll("colgroup").forEach((c) => c.querySelector("col[style]") ?? c.remove());
  // An empty line the writer left stays one: the writers drop empty paragraphs of converted files.
  root.querySelectorAll("p").forEach((p) => {
    if (p.textContent || p.querySelector("img,br") || p.closest("td,th,li")) return;
    p.setAttribute("data-blank", "");
    p.append(doc.createElement("br"));
  });
  // `waraq-abjad` is our own counter style: printed pages carry its rule (see PRINT_CSS).
  return sanitizeFragment(root.innerHTML);
}

export const ABJAD = `@counter-style waraq-abjad { system: alphabetic; symbols: "أ" "ب" "ج" "د" "هـ" "و" "ز" "ح" "ط" "ي" "ك" "ل" "م" "ن" "س" "ع" "ف" "ص" "ق" "ر" "ش" "ت" "ث" "خ" "ذ" "ض" "ظ" "غ"; suffix: ". "; }`;

/** How the text looks on paper: the same rules the editor's page follows (write.css). */
export const PRINT_CSS = `${ABJAD}
h1 { font-size: 20pt; font-weight: 400; margin: 18pt 0 6pt; } h2 { font-size: 16pt; font-weight: 400; margin: 16pt 0 6pt; } h3 { font-size: 14pt; font-weight: 400; margin: 14pt 0 4pt; }
h4 { font-size: 12pt; margin: 12pt 0 4pt; } h5, h6 { font-size: 11pt; margin: 12pt 0 4pt; }
p { margin: 0 0 8pt; }
p[data-role="title"] { font-size: 26pt; line-height: 1.3; margin-bottom: 4pt; }
p[data-role="subtitle"] { font-size: 15pt; color: #5f6368; margin-bottom: 14pt; }
ul, ol { margin: 0 0 8pt; padding-inline-start: 2em; } li > p { margin: 0 0 3pt; }
blockquote { margin: 0 0 8pt; padding-inline-start: 1em; border-inline-start: 3px solid #bbb; }
pre { background: #f4f4f4; padding: 8pt; border-radius: 4px; } mark { background: #fff2a8; }
th { background: #f1f3f4; text-align: start; } td > p, th > p { margin: 0; }
thead { display: table-header-group; } img { break-inside: avoid; }
hr { border: 0; border-top: 1px solid #bbb; margin: 12pt 0; } a { color: #0b57d0; }
table { table-layout: fixed; }`;

const utf8 = (s: string) => new TextEncoder().encode(s);

/** What the platform does for the export (injected, so the rest runs in tests). */
export type OutDeps = {
  printPdf(html: string, page: PageOpts, signal: AbortSignal): Promise<Uint8Array>;
  fontCss(html: string, base: string): Promise<string>;
  /** The pages of a PDF, one under the other, as one PNG. */
  longPicture(pdf: Uint8Array, trim: boolean): Promise<Uint8Array>;
};

const pageOpts = (s: PageSetup): PageOpts => ({ size: s.size, landscape: s.landscape, marginMm: s.margins[0], margins: s.margins });

async function makePdf(title: string, body: string, s: PageSetup, deps: OutDeps, signal: AbortSignal): Promise<Uint8Array> {
  const { htmlDocument } = await import("../convert/fromHtml");
  const css = `${await deps.fontCss(body, s.font)}\n${PRINT_CSS}
html { font-family: "${s.font}", "IBM Plex Sans Arabic", sans-serif; font-size: ${s.sizePt}pt; line-height: ${s.lineHeight}; }
${s.columns > 1 ? `body { column-count: ${s.columns}; column-gap: 10mm; }` : ""}`;
  let pdf = await deps.printPdf(htmlDocument(title, body, pageOpts(s), css), pageOpts(s), signal);
  // What sits in the margins is drawn on the finished pages: print engines differ too much there.
  if (s.color || s.watermark.trim() || s.header.trim() || s.footer.trim() || s.numbers !== "none") {
    const { addHeaderFooter, renderWatermark, watermarkPdf } = await import("../tools/watermark");
    if (s.color) pdf = await (await import("./pageColor")).colorPages(pdf, s.color);
    if (s.watermark.trim()) pdf = await watermarkPdf(pdf, await renderWatermark(s.watermark.trim(), "#777777"), { opacity: 0.16, diagonal: true });
    if (s.header.trim() || s.footer.trim()) pdf = await addHeaderFooter(pdf, { header: s.header, footer: s.footer, align: s.numbers === "center" && s.footer.trim() ? "start" : "center", size: 9, skipFirst: s.skipFirst });
    if (s.numbers !== "none") pdf = await (await import("../tools/stamp")).numberPages(pdf, { pos: s.numbers === "center" ? "center" : "outer", start: s.skipFirst ? 2 : 1, format: "n", skipFirst: s.skipFirst });
  }
  return pdf;
}

/** The finished file. `html`: what the editor holds (`getHTML()`). */
export async function makeFile(fmt: OutFmt, title: string, html: string, setup: PageSetup, deps: OutDeps, signal: AbortSignal = new AbortController().signal): Promise<Uint8Array> {
  const body = exportBody(html);
  const w = await import("../convert/fromHtml");
  switch (fmt) {
    case "pdf":
      return makePdf(title, body, setup, deps, signal);
    case "png":
      return deps.longPicture(await makePdf(title, body, { ...setup, numbers: "none", header: "", footer: "" }, deps, signal), true);
    case "docx": {
      const o: DocxSetup = { ...pageOpts(setup), header: setup.header.trim(), footer: setup.footer.trim(), numbers: setup.numbers, skipFirst: setup.skipFirst, font: setup.font, sizePt: setup.sizePt, pageColor: setup.color ?? undefined };
      return w.htmlToDocx(title, body, o);
    }
    case "odt":
      return (await import("../convert/toOdt")).htmlToOdt(title, body);
    case "epub":
      return (await import("../convert/toEpub")).htmlToEpub(title, body);
    case "txt":
      return utf8(w.htmlToText(body));
    case "md":
      return utf8(w.htmlToMarkdown(body));
    case "html":
      return utf8(w.htmlDocument(title, body, pageOpts(setup), PRINT_CSS));
  }
}
