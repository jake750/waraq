// A note or a document out of Waraq, as PDF, Word, ODT, EPUB, HTML, Markdown, text or one long
// picture. Everything goes through the same writers the converter uses; the stored HTML is first
// turned into plain elements they all know (to-dos, recordings, the contents list).

import { letterDir } from "../text/side";
import type { PageOpts } from "../convert/fromHtml";
import type { DocxSetup } from "../convert/toDocx";
import { safeLink, sanitizeFragment } from "../convert/sanitize";
import type { NumberStyle } from "./margins";
import { mathLine, toMathML } from "./math";
import { settledHtml } from "./review";
import { bakeStyles, type Styles } from "./styles";

/** "png": one long picture; "pages": a picture of each page. */
export type OutFmt = "pdf" | "docx" | "odt" | "txt" | "md" | "html" | "epub" | "png" | "pages";
export const OUT_FMTS: OutFmt[] = ["pdf", "docx", "odt", "txt", "md", "html", "epub", "png", "pages"];
export const OUT_MIME: Record<OutFmt, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  txt: "text/plain",
  md: "text/markdown",
  html: "text/html",
  epub: "application/epub+zip",
  png: "image/png",
  pages: "image/png",
};
/** A comment written beside the text, for the Word file. */
export type OutComment = { id: string; text: string; at: number };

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
  /** What the first page has instead, when `skipFirst`; and the even pages, when `oddEven`. */
  firstHeader?: string;
  firstFooter?: string;
  oddEven?: boolean;
  evenHeader?: string;
  evenFooter?: string;
  headAlign?: "start" | "center" | "end";
  numberStyle?: NumberStyle;
  /** Around the number: "Page {n} of {total}". */
  numberText?: string;
  numbersTop?: boolean;
  startAt?: number;
  /** A number beside every line of the text: one run through the document, or from 1 on every page. */
  lineNumbers?: "all" | "page" | null;
  /** Written on one endless sheet as wide as `width` says; a saved file still has the pages above. */
  pageless?: boolean;
  width?: "narrow" | "medium" | "wide" | "full";
  /** The document's own looks for its styles. */
  styles?: Styles;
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

/** Formats drawn by a browser engine: the rest get timelines and equations in plainer parts. */
const DRAWN = new Set<OutFmt>(["pdf", "png", "pages", "html"]);
const idOf = (href: string) => {
  try {
    return decodeURIComponent(href.slice(1));
  } catch {
    return href.slice(1);
  }
};

/** The editor's HTML as plain elements any writer (or browser) understands. */
export function exportBody(html: string, fmt: OutFmt = "html", styles?: Styles): string {
  const root = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html").body;
  const doc = root.ownerDocument;
  // Word holds suggested edits as its own; any other file gets the text with them taken in.
  if (fmt !== "docx") settledHtml(root);
  for (const i of root.querySelectorAll("img[data-edits],img[data-orig]")) ["data-edits", "data-orig"].forEach((a) => i.removeAttribute(a));
  if (fmt !== "pdf" && fmt !== "png" && fmt !== "pages") root.querySelectorAll("span[data-ln]").forEach((s) => s.remove());
  root.querySelectorAll("span[data-day],span[data-options],span[data-blank-text]").forEach((s) => s.replaceWith(...s.childNodes));
  // A heading row is repeated at the top of every page its table runs onto.
  for (const row of root.querySelectorAll("table > tbody > tr:first-child"))
    if (fmt !== "docx" && DRAWN.has(fmt) && row.children.length && row.nextElementSibling && [...row.children].every((c) => c.tagName === "TH" && c.getAttribute("rowspan") !== "2")) {
      const head = doc.createElement("thead");
      row.parentElement!.before(head);
      head.append(row);
    }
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
  if (styles) bakeStyles(root, styles);
  for (const a of root.querySelectorAll("div[data-audio],div[data-file]")) {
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
  // Bookmarks, and the links inside the document that point at them or at a heading.
  const places = new Map<string, string>();
  root.querySelectorAll("span[data-bookmark]").forEach((s, i) => {
    const a = Object.assign(doc.createElement("a"), { id: `bm${i + 1}` });
    const name = s.getAttribute("data-bookmark") ?? "";
    if (!places.has(name)) places.set(name, a.id);
    s.replaceWith(a);
  });
  const heads = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  for (const a of root.querySelectorAll('a[href^="#"]')) {
    const to = idOf(a.getAttribute("href")!);
    const h = heads.find((x) => x.id === to || x.textContent?.trim() === to);
    if (h && !places.has(to)) h.id ||= `h${heads.indexOf(h) + 1}`;
    const id = places.get(to) ?? h?.id;
    if (id) a.setAttribute("href", `#${id}`);
  }
  // Footnotes: a small number in the line, and the notes under a line at the end.
  const notes = [...root.querySelectorAll("sup[data-footnote]")];
  if (notes.length) {
    const end = doc.createElement("section");
    end.setAttribute("data-footnotes", "");
    if (fmt !== "md" && fmt !== "txt") end.append(doc.createElement("hr"));
    notes.forEach((s, i) => {
      const n = String(i + 1);
      const a = Object.assign(doc.createElement("a"), { id: `fr${n}` });
      a.setAttribute("href", `#fn${n}`);
      a.setAttribute("data-fn", n);
      a.append(Object.assign(doc.createElement("sup"), { textContent: n }));
      const p = Object.assign(doc.createElement("p"), { id: `fn${n}` });
      p.setAttribute("data-note", n);
      p.setAttribute("style", "font-size: 9pt; margin-bottom: 3pt");
      p.append(Object.assign(doc.createElement("sup"), { textContent: n }), ` ${s.getAttribute("data-footnote")}`);
      s.replaceWith(a);
      end.append(p);
    });
    // Under the last line, on pages that lie as it does.
    const last = root.lastElementChild;
    (last?.hasAttribute("data-turned") ? last : root).append(end);
  }
  // Equations. Word gets its own (toDocx.ts reads data-math); text formats get plain characters.
  for (const s of root.querySelectorAll("span[data-math]")) {
    const src = s.getAttribute("data-math") ?? "";
    if (DRAWN.has(fmt) || fmt === "epub") s.innerHTML = toMathML(src);
    // Kept in one left-to-right piece inside an Arabic line.
    else s.textContent = `\u2066${mathLine(src)}\u2069`;
    if (fmt !== "docx") s.removeAttribute("data-math");
  }
  if (!DRAWN.has(fmt))
    for (const line of root.querySelectorAll("div[data-timeline]")) {
      const out = [...line.children].flatMap((step) =>
        [...step.children].map((p, i) => {
          if (i) p.setAttribute("data-indent", "1");
          else {
            const b = doc.createElement("strong");
            b.append("● ", ...p.childNodes);
            p.append(b);
          }
          return p;
        }),
      );
      line.replaceWith(...out);
    }
  if (fmt !== "docx") root.querySelectorAll("span[data-comment]").forEach((s) => s.replaceWith(...s.childNodes));
  root.querySelectorAll("img[data-ink]").forEach((i) => i.removeAttribute("data-ink"));
  root.querySelectorAll("a[href]").forEach((a) => safeLink(a.getAttribute("href")!) || a.removeAttribute("href"));
  // `dir="auto"` does not look into blocks that have their own, so lists and tables say it outright.
  root.querySelectorAll("ul,ol,table,div[data-timeline],div[data-step]").forEach((e) => {
    const d = letterDir(e.textContent ?? "");
    if (d && !/^(rtl|ltr)$/.test(e.getAttribute("dir") ?? "")) e.setAttribute("dir", d);
  });
  root.querySelectorAll("colgroup").forEach((c) => c.querySelector("col[style]") ?? c.remove());
  // An empty line the writer left stays one: the writers drop empty paragraphs of converted files.
  root.querySelectorAll("p").forEach((p) => {
    const number = p.querySelector("span[data-ln]")?.textContent ?? "";
    if (p.textContent !== number || p.querySelector("img,br") || p.closest("td,th,li")) return;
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
p { margin: 0 0 8pt; } p, h1, h2, h3, h4, h5, h6 { white-space: pre-wrap; }
p[data-role="title"] { font-size: 26pt; line-height: 1.3; margin-bottom: 4pt; }
p[data-role="subtitle"] { font-size: 15pt; color: #5f6368; margin-bottom: 14pt; }
p[data-role="caption"] { font-size: 10pt; color: #5f6368; }
section[data-footnotes] { margin-top: 16pt; } section[data-footnotes] hr { width: 30%; margin: 0 0 6pt; margin-inline-end: 70%; } a[data-fn] { text-decoration: none; }
div[data-timeline] { margin: 0 0 8pt; } div[data-step] { position: relative; margin-inline-start: 5pt; padding: 0 14pt 6pt; border-inline-start: 2px solid #c3cbe0; break-inside: avoid; }
div[data-step]::before { content: ""; position: absolute; inset-block-start: 6pt; inset-inline-start: -6px; width: 10px; height: 10px; border-radius: 50%; background: #3c56c4; }
div[data-step] > p:first-child { font-weight: 700; margin-bottom: 1pt; } div[data-step] > p:last-child { margin-bottom: 0; }
ul, ol { margin: 0 0 8pt; padding-inline-start: 2em; } li > p { margin: 0 0 3pt; }
blockquote { margin: 0 0 8pt; padding-inline-start: 1em; border-inline-start: 3px solid #bbb; }
pre { background: #f4f4f4; padding: 8pt; border-radius: 4px; } mark { background: #fff2a8; }
th { background: #f1f3f4; text-align: start; } td, th { padding: 0.35em 0.55em; } td > p, th > p { margin: 0; } table { margin: 0 0 0.6em; } body > :first-child { margin-top: 0; }
thead { display: table-header-group; } img, tr { break-inside: avoid; } h1, h2, h3, h4, h5, h6, p[data-role="title"] { break-after: avoid; } p { orphans: 2; widows: 2; }
hr { border: 0; border-top: 1px solid #bbb; margin: 12pt 0; } a { color: #0b57d0; }
table { table-layout: fixed; }
span[data-tab] { white-space: pre; tab-size: 0; }`;
/** The number of a line, in the margin beside it. Print engines draw nothing in a page's own margins, so the sides' are the body's padding here. */
const lineCss = ([, right, , left]: PageSetup["margins"]) => `body { position: relative; padding: 0 ${right}mm 0 ${left}mm; } span[data-ln] { position: absolute; right: calc(100% - ${left - 4}mm); color: #5f6368; font: 400 8pt "IBM Plex Sans Arabic", sans-serif; letter-spacing: 0; text-indent: 0; white-space: nowrap; direction: ltr; }
span[data-ln="right"] { right: auto; left: calc(100% - ${right - 4}mm); }`;

const TABS = /<span\b[^>]*\bdata-tab\b[^>]*>\t<\/span>/g;
const FN_MARK = /<a\b[^>]*\bdata-fn="(\d+)"[^>]*>.*?<\/a>/g;
const FN_NOTE = /(<p\b[^>]*\bdata-note="\d+"[^>]*>)<sup>(\d+)<\/sup>/g;
const utf8 = (s: string) => new TextEncoder().encode(s);

/** What the platform does for the export (injected, so the rest runs in tests). */
export type OutDeps = {
  printPdf(html: string, page: PageOpts, signal: AbortSignal): Promise<Uint8Array>;
  fontCss(html: string, base: string): Promise<string>;
  /** The pages of a PDF, one under the other, as one PNG. */
  longPicture(pdf: Uint8Array, trim: boolean): Promise<Uint8Array>;
  /** Every page of a PDF as a PNG. */
  pagePictures(pdf: Uint8Array): Promise<Uint8Array[]>;
};

const pageOpts = (s: PageSetup): PageOpts => ({ size: s.size, landscape: s.landscape, marginMm: s.margins[0], margins: s.margins });

async function makePdf(title: string, body: string, s: PageSetup, deps: OutDeps, signal: AbortSignal): Promise<Uint8Array> {
  const { htmlDocument, PAPER_MM } = await import("../convert/fromHtml");
  const numbered = body.includes("data-ln=");
  const css = `${await deps.fontCss(body, s.font)}\n${PRINT_CSS}
html { font-family: "${s.font}", "IBM Plex Sans Arabic", sans-serif; font-size: ${s.sizePt}pt; line-height: ${s.lineHeight}; }
${s.columns > 1 ? `body { column-count: ${s.columns}; column-gap: 10mm; }` : ""}${numbered ? lineCss(s.margins) : ""}`;
  const { cutPieces, joinPieces } = await import("./pieces");
  const pieces = cutPieces(body);
  const made: Uint8Array[] = [];
  for (const p of pieces) {
    const opts = pageOpts({ ...s, landscape: s.landscape !== p.turned, ...(numbered ? { margins: [s.margins[0], 0, s.margins[2], 0] } : {}) });
    // Print engines round the paper's size up: lines end where they do on the screen only in the true width.
    const across = PAPER_MM[s.size][opts.landscape ? 1 : 0] - s.margins[1] - s.margins[3];
    made.push(await deps.printPdf(htmlDocument(title, p.html, opts, `${css}\nbody { box-sizing: content-box; max-width: ${across}mm; }`), opts, signal));
  }
  let pdf = made.length > 1 ? await joinPieces(made, title) : made[0];
  // What sits in the margins is drawn on the finished pages: print engines differ too much there.
  const said = [s.header, s.footer, s.firstHeader, s.firstFooter, s.evenHeader, s.evenFooter].some((x) => x?.trim());
  if (s.color || s.watermark.trim() || said || s.numbers !== "none") {
    if (s.color) pdf = await (await import("./pageColor")).colorPages(pdf, s.color);
    if (s.watermark.trim()) {
      const { renderWatermark, watermarkPdf } = await import("../tools/watermark");
      pdf = await watermarkPdf(pdf, await renderWatermark(s.watermark.trim(), "#777777"), { opacity: 0.16, diagonal: true });
    }
    pdf = await (await import("./margins")).stampMargins(pdf, s);
  }
  return pdf;
}

/** A picture of every page, in order, with its header, footer and number. */
export async function makePages(title: string, html: string, setup: PageSetup, deps: OutDeps, signal: AbortSignal = new AbortController().signal): Promise<Uint8Array[]> {
  return deps.pagePictures(await makePdf(title, exportBody(html, "pages", setup.styles), setup, deps, signal));
}

/** The finished file. `html`: what the editor holds (`getHTML()`). */
export async function makeFile(fmt: Exclude<OutFmt, "pages">, title: string, html: string, setup: PageSetup, deps: OutDeps, signal: AbortSignal = new AbortController().signal, comments: OutComment[] = []): Promise<Uint8Array> {
  const body = exportBody(html, fmt, setup.styles);
  const w = await import("../convert/fromHtml");
  switch (fmt) {
    case "pdf":
      return makePdf(title, body, setup, deps, signal);
    case "png":
      return deps.longPicture(await makePdf(title, body, { ...setup, numbers: "none", header: "", footer: "", firstHeader: "", firstFooter: "", evenHeader: "", evenFooter: "" }, deps, signal), true);
    case "docx": {
      const o: DocxSetup = { ...pageOpts(setup), header: setup.header.trim(), footer: setup.footer.trim(), numbers: setup.numbers, skipFirst: setup.skipFirst, font: setup.font, sizePt: setup.sizePt, pageColor: setup.color ?? undefined, more: setup };
      return w.htmlToDocx(title, body, { ...o, comments });
    }
    case "odt":
      return (await import("../convert/toOdt")).htmlToOdt(title, body, setup);
    case "epub":
      return (await import("../convert/toEpub")).htmlToEpub(title, body);
    case "txt":
      // [1] in the line and before its note.
      return utf8(w.htmlToText(body.replace(TABS, "\ue009").replace(FN_MARK, "[$1]").replace(FN_NOTE, "$1[$2]")).replace(/\ue009/g, "\t"));
    case "md":
      // Markdown's own footnotes; the marks go through as plain letters, which are never escaped.
      return utf8(w.htmlToMarkdown(body.replace(FN_MARK, "WARAQFN$1X").replace(FN_NOTE, "$1WARAQFN$2X:")).replace(/WARAQFN(\d+)X/g, "[^$1]"));
    case "html":
      return utf8(w.htmlDocument(title, body, pageOpts(setup), body.includes("data-turned") ? `${PRINT_CSS}\n@page turned { size: ${w.cssPaper(setup.size, !setup.landscape)}; } div[data-turned] { page: turned; }` : PRINT_CSS));
  }
}
