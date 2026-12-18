// Writers that take sanitized HTML: plain text, Markdown, a printable HTML page, and DOCX.
import TurndownService from "turndown";
import { escapeHtml } from "./sanitize";

export type PageOpts = { size: "A4" | "Letter" | "A5" | "Legal"; landscape: boolean; marginMm: number; /** top, right, bottom, left in mm, when they differ from `marginMm`. */ margins?: [number, number, number, number] };
/** Paper sizes in mm, upright. */
export const PAPER_MM: Record<PageOpts["size"], [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4], A5: [148, 210], Legal: [215.9, 355.6] };
export const DEFAULT_PAGE: PageOpts = { size: "A4", landscape: false, marginMm: 18 };

export const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "UL", "OL", "TABLE", "TR", "BLOCKQUOTE", "PRE", "FIGURE", "HEADER", "FOOTER", "DL", "DT", "DD", "HR"]);

export const parse = (body: string) => new DOMParser().parseFromString(`<!doctype html><body>${body}</body>`, "text/html").body;

// ---- Plain text ---------------------------------------------------------------
export function htmlToText(body: string): string {
  let out = "";
  const nl = (n: number) => {
    out = out.replace(/[ \t]+$/, "");
    const have = /\n*$/.exec(out)![0].length;
    if (out && have < n) out += "\n".repeat(n - have);
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      out += (node.textContent ?? "").replace(/\s+/g, " ");
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName;
    if (tag === "BR") return void (out += "\n");
    if (tag === "TABLE") {
      nl(2);
      for (const tr of Array.from(el.querySelectorAll("tr"))) {
        out += Array.from(tr.children)
          .map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())
          .join("\t");
        out += "\n";
      }
      nl(2);
      return;
    }
    if (tag === "LI") {
      nl(1);
      out += el.parentElement?.tagName === "OL" ? `${Array.from(el.parentElement.children).indexOf(el) + 1}. ` : "- ";
    } else if (BLOCK.has(tag)) nl(2);
    el.childNodes.forEach(walk);
    if (tag === "LI") nl(1);
    else if (BLOCK.has(tag)) nl(2);
  };
  parse(body).childNodes.forEach(walk);
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^ +/gm, "").trim() + "\n";
}

// ---- Markdown -------------------------------------------------------------------
export function htmlToMarkdown(body: string): string {
  const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced" });
  td.addRule("table", {
    filter: "table",
    replacement: (_c, node) => {
      const rows = Array.from((node as HTMLElement).querySelectorAll("tr")).map((tr) =>
        Array.from(tr.children).map((c) => (c.textContent ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim()),
      );
      if (!rows.length) return "";
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
      return `\n\n${line(rows[0])}\n|${" --- |".repeat(width)}\n${rows.slice(1).map(line).join("\n")}\n\n`;
    },
  });
  // data: URLs would bloat the Markdown; images aren't kept (ledgered). A rule, because turndown's own for pictures wins over remove().
  td.addRule("noPictures", { filter: "img", replacement: () => "" });
  return td.turndown(parse(body)).trim() + "\n";
}

// ---- Printable HTML page ---------------------------------------------------------------
const FONTS = `"Traditional Arabic", "Simplified Arabic", "Noto Naskh Arabic", "Amiri", "Segoe UI", Arial, sans-serif`;

export function htmlDocument(title: string, body: string, opts: PageOpts = DEFAULT_PAGE, css = ""): string {
  const size = `${opts.size} ${opts.landscape ? "landscape" : "portrait"}`;
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(title)}</title>
<style>
@page { size: ${size}; margin: ${opts.margins ? opts.margins.map((m) => `${m}mm`).join(" ") : `${opts.marginMm}mm`}; }
html { font-family: ${FONTS}; font-size: 12pt; line-height: 1.6; color: #111; }
body { margin: 0; unicode-bidi: plaintext; }
h1 { font-size: 20pt; } h2 { font-size: 16pt; } h3 { font-size: 14pt; }
h1, h2, h3 { line-height: 1.3; page-break-after: avoid; break-after: avoid; }
p { margin: 0 0 0.7em; text-align: start; }
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; width: 100%; margin: 0.6em 0; page-break-inside: auto; }
tr { page-break-inside: avoid; }
td, th { border: 1px solid #888; padding: 4px 8px; vertical-align: top; text-align: start; }
pre, code { font-family: Consolas, "Courier New", monospace; white-space: pre-wrap; }
blockquote { margin: 0 1.5em; color: #333; }
${css}
</style></head>
<body>${body}</body></html>`;
}

// ---- DOCX ----------------------------------------------------------------------------------
// The writer and the docx library (about 240 kB) are loaded only when a DOCX is written.
export async function htmlToDocx(title: string, body: string, setup?: import("./toDocx").DocxSetup): Promise<Uint8Array> {
  return (await import("./toDocx")).htmlToDocx(title, body, setup);
}
