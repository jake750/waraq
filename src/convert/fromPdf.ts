// PDF → text, Markdown, DOCX (from the Plan 1 reading-order layout) and PDF → page images.
import { pageCanvas } from "../pdf/pageCanvas";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { pageLayout, type PageLayout } from "../text/search";
import { detectRtl } from "../text/arabic";
import { escapeHtml } from "./sanitize";

/** `cells`: the line has wide gaps inside (a table row or tab-separated columns). */
export type Line = { text: string; size: number; baseline: number; width?: number; cells?: boolean; parts?: string[] };
export type Para = { text: string; heading: boolean; rtl: boolean };

/** Lines of a page layout with their font size and baseline (from the per-character boxes). Lone page numbers are dropped. */
export function linesOf(layout: PageLayout): Line[] {
  const out: Line[] = [];
  let start = 0;
  const parts = layout.text.split("\n");
  for (const text of parts) {
    const at = start;
    start += text.length + 1; // + the "\n" box
    // Blank lines and page numbers are skipped before their boxes are looked at.
    if (!text.trim() || /^[\d٠-٩\s\-–—|]+$/.test(text)) continue;
    // One pass over the line's boxes (no copies, no spread into Math.max, which overflows on huge lines).
    const sizes: number[] = [];
    let left = Infinity;
    let right = -Infinity;
    let first: PageLayout["boxes"][number] | undefined;
    for (let i = at; i < at + text.length && i < layout.boxes.length; i++) {
      const b = layout.boxes[i];
      if (!(b.h > 0)) continue;
      first ??= b;
      sizes.push(b.h / 1.1);
      if (b.x < left) left = b.x;
      if (b.x + b.w > right) right = b.x + b.w;
    }
    sizes.sort((a, b) => a - b);
    const size = sizes[Math.floor(sizes.length / 2)] ?? 12;
    const baseline = first ? first.y + 0.22 * size : 0;
    const width = first ? right - left : 0;
    // A space that spans a wide gap separates table cells or tab columns.
    const wide = (c: string, i: number) => c === " " && (layout.boxes[at + i]?.w ?? 0) > size * 1.5;
    let cells = false;
    for (let i = 0; i < text.length && !cells; i++) cells = wide(text[i], i);
    const parts: string[] = [];
    if (cells) {
      let from = 0;
      for (let i = 0; i <= text.length; i++) {
        if (i < text.length && !wide(text[i], i)) continue;
        parts.push(text.slice(from, i).trim());
        from = i + 1;
      }
    }
    out.push({ text, size, baseline, width, cells, ...(cells ? { parts: parts.filter(Boolean) } : {}) });
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 12;
};

const LIST_MARK = /^\s*([●•▪◦·○■\-–—*]|[\d٠-٩]+[.)]|[a-zA-Zأ-ي][.)])\s/;

/** Joins lines into paragraphs. A new one starts on a size change, a gap wider than 1.5× the line height,
 *  a change of direction, a list marker, or after a short line (a paragraph's last line). */
export function paragraphsOf(lines: Line[], bodySize: number): Para[] {
  const paras: Para[] = [];
  let cur: Line[] = [];
  const flush = () => {
    if (!cur.length) return;
    const text = cur.map((l) => l.text.trim()).join(" ");
    paras.push({ text, heading: cur[0].size >= bodySize * 1.25, rtl: detectRtl(text) });
    cur = [];
  };
  let full = 0;
  for (const l of lines) if ((l.width ?? 0) > full) full = l.width ?? 0;
  // Each line's direction is worked out once, not once as itself and once as the line before.
  let prevRtl = false;
  for (const l of lines) {
    const prev = cur[cur.length - 1];
    const rtl = detectRtl(l.text);
    if (prev) {
      const gap = Math.abs(prev.baseline - l.baseline);
      const sizeChange = Math.abs(prev.size - l.size) > Math.max(1, prev.size * 0.15);
      const short = full > 0 && prev.width !== undefined && prev.width < full * 0.8;
      const turn = prevRtl !== rtl;
      const row = prev.cells || l.cells;
      if (sizeChange || gap > Math.max(prev.size, l.size) * 1.5 || l.baseline > prev.baseline || short || turn || row || LIST_MARK.test(l.text))
        flush();
    }
    cur.push(l);
    prevRtl = rtl;
  }
  flush();
  return paras;
}

/** Every page's lines and the document's body size (the median line size). */
export async function pdfLines(doc: PDFDocumentProxy, onPage?: (done: number) => void, signal?: AbortSignal): Promise<{ pages: Line[][]; body: number }> {
  const pages: Line[][] = [];
  for (let i = 0; i < doc.numPages; i++) {
    if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
    pages.push(linesOf(await pageLayout(doc, i)));
    onPage?.(i + 1);
  }
  return { pages, body: median(pages.flat().map((l) => l.size)) };
}

/** All paragraphs of the document, page by page. */
export async function pdfParagraphs(doc: PDFDocumentProxy, onPage?: (done: number) => void, signal?: AbortSignal): Promise<Para[][]> {
  const { pages, body } = await pdfLines(doc, onPage, signal);
  return pages.map((lines) => paragraphsOf(lines, body));
}

export async function pdfToText(doc: PDFDocumentProxy, onPage?: (n: number) => void, signal?: AbortSignal): Promise<string> {
  const pages = await pdfParagraphs(doc, onPage, signal);
  return pages.map((ps) => ps.map((p) => p.text).join("\n\n")).filter(Boolean).join("\n\n") + "\n";
}

export async function pdfToMarkdown(doc: PDFDocumentProxy, onPage?: (n: number) => void, signal?: AbortSignal): Promise<string> {
  const pages = await pdfParagraphs(doc, onPage, signal);
  return (
    pages
      .map((ps) => ps.map((p) => (p.heading ? `# ${p.text}` : p.text.replace(/^([#>*+-]|\d+\.)\s/, "\\$1 "))).join("\n\n"))
      .filter(Boolean)
      .join("\n\n") + "\n"
  );
}

export function paragraphsToHtml(pages: Para[][]): string {
  return pages
    .flat()
    .map((p) => {
      const dir = p.rtl ? "rtl" : "ltr";
      return p.heading ? `<h2 dir="${dir}">${escapeHtml(p.text)}</h2>` : `<p dir="${dir}">${escapeHtml(p.text)}</p>`;
    })
    .join("\n");
}

export async function pdfToDocx(doc: PDFDocumentProxy, onPage?: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array> {
  const pages = await pdfParagraphs(doc, onPage, signal);
  // Loaded here, not at the top: the reader's reflow view uses this file, and docx is big.
  const { htmlToDocx } = await import("./fromHtml");
  return htmlToDocx("", paragraphsToHtml(pages));
}

/** One page as PNG/JPG at `dpi` (browser only: uses a canvas). The bitmap is capped at ~40 MP. */
export async function renderPageImage(doc: PDFDocumentProxy, pageIndex: number, fmt: "png" | "jpg", dpi: number): Promise<Uint8Array> {
  const page = await doc.getPage(pageIndex + 1);
  try {
    const unit = page.getViewport({ scale: 1 });
    const scale = Math.min(dpi / 72, Math.sqrt(40e6 / (unit.width * unit.height)));
    const viewport = page.getViewport({ scale });
    const canvas = pageCanvas();
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // JPG has no transparency; PNG gets a white page like paper
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, fmt === "png" ? "image/png" : "image/jpeg", 0.9));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error("encode failed");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    page.cleanup();
  }
}

/** One page's pixels (RGBA, white paper) at `dpi`, capped at ~40 MP like `renderPageImage`. */
export async function renderPagePixels(doc: PDFDocumentProxy, pageIndex: number, dpi: number): Promise<{ rgba: Uint8ClampedArray; w: number; h: number }> {
  const page = await doc.getPage(pageIndex + 1);
  try {
    const unit = page.getViewport({ scale: 1 });
    const scale = Math.min(dpi / 72, Math.sqrt(40e6 / (unit.width * unit.height)));
    const viewport = page.getViewport({ scale });
    const canvas = pageCanvas();
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport }).promise;
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    canvas.width = canvas.height = 0;
    return { rgba: data, w: width, h: height };
  } finally {
    page.cleanup();
  }
}
