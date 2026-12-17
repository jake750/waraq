// A comment summary: a new PDF with, for each page that has comments, a picture of the page with
// numbered markers and the comments listed beside it (kind, text, replies, state), for printing
// or sending to someone without a PDF app that shows comments.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { drawTextBox, embedFonts, wrap, type FontPair, type Fonts } from "./write";
import { paragraphRtl } from "./bidi";
import { markBounds } from "./geometry";
import { TEXT_LH, isMarkup, type Mark } from "./marks";

/** A page drawn as a picture, and where a point of the page (PDF user space) lands on it in pixels. */
export type PageShot = { png: Uint8Array; w: number; h: number; toPx(x: number, y: number): [number, number] };
export type SummaryStrings = { title: string; page(n: number): string; more: string; label(m: Mark): string; status(m: Mark): string | null };

/** The marks a summary lists: comments, not pictures, links, redactions or text that is part of the page. */
export function commentsOf(marks: Mark[]): Mark[] {
  return marks.filter((m) => {
    if (m.kind === "image") return false;
    if (m.kind === "rect" && (m.redact || m.link || m.field)) return false;
    if (m.kind === "text" && (m.invisible || m.cover)) return false;
    return true;
  });
}

/** What a comment says, as lines of the list: "3. Note · Sara" (who wrote it, when known), its text, then its replies and state. */
export function entryText(m: Mark, k: number, s: SummaryStrings): string {
  const lines = [`${k}. ${s.label(m)}${m.author ? ` · ${m.author}` : ""}`];
  if (isMarkup(m)) {
    // The marked words in quotes, then what the reviewer says: a comment, or the replacement.
    if (m.text?.trim()) lines.push(`«${m.text.trim()}»`);
    if (m.kind === "strike" && m.replace !== undefined) lines.push(`→ ${m.replace.trim()}`);
    else if (m.comment?.trim()) lines.push(m.comment.trim());
  } else if ("text" in m && m.text?.trim()) lines.push(m.text.trim());
  if (m.kind === "note" || isMarkup(m)) for (const r of m.replies ?? []) lines.push(`— ${r.author ? `${r.author}: ` : ""}${r.text}`);
  const st = s.status(m);
  if (st) lines.push(`[${st}]`);
  return lines.join("\n");
}

const PAGE: [number, number] = [595.28, 841.89];
const M = 36;
const SIZE = 10;
const LH = SIZE * TEXT_LH;
const INK: [number, number, number] = [0.1, 0.1, 0.12];
const MUTED: [number, number, number] = [0.4, 0.4, 0.45];
const DOT = rgb(0.85, 0.2, 0.2);

const heightOf = (text: string, width: number, fonts: Fonts) =>
  text.split("\n").reduce((h, para) => h + Math.max(1, wrap(para, width, SIZE, fonts, paragraphRtl(para)).length) * LH, 0);

/** The summary PDF of `marks` on a document of `pages` pages. */
export async function commentSummary(marks: Mark[], pages: number, shot: (page: number) => Promise<PageShot>, fontPair: FontPair, s: SummaryStrings): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(s.title);
  const fonts = await embedFonts(pdf, fontPair);
  const helv = await pdf.embedFont(StandardFonts.HelveticaBold);
  const text = (page: ReturnType<PDFDocument["addPage"]>, t: string, x: number, y: number, width: number, size = SIZE, color = INK) =>
    drawTextBox(page, { id: "", page: 0, kind: "text", at: [x, y], width, text: t, size, color, align: "start" }, fonts);
  const list = commentsOf(marks);
  for (let i = 0; i < pages; i++) {
    const here = list.filter((m) => m.page === i);
    if (!here.length) continue;
    const pic = await shot(i);
    let page = pdf.addPage(PAGE);
    text(page, s.page(i + 1), M, PAGE[1] - M, PAGE[0] - 2 * M, 13);
    // The page picture on the left (in reading order it is still "the page, then its comments").
    const top = PAGE[1] - M - 26;
    const k = Math.min(250 / pic.w, (top - M) / pic.h);
    const [iw, ih] = [pic.w * k, pic.h * k];
    const img = await pdf.embedPng(pic.png);
    page.drawImage(img, { x: M, y: top - ih, width: iw, height: ih });
    page.drawRectangle({ x: M, y: top - ih, width: iw, height: ih, borderColor: rgb(0.8, 0.8, 0.82), borderWidth: 0.5 });
    here.forEach((m, n) => {
      const b = markBounds(m);
      const [px, py] = pic.toPx(b.x, b.y + b.h);
      const [x, y] = [M + Math.min(Math.max(px, 0), pic.w) * k, top - Math.min(Math.max(py, 0), pic.h) * k];
      page.drawCircle({ x, y, size: 7, color: DOT });
      const label = String(n + 1);
      page.drawText(label, { x: x - helv.widthOfTextAtSize(label, 7.5) / 2, y: y - 2.7, size: 7.5, font: helv, color: rgb(1, 1, 1) });
    });
    // The list beside it, carried on to more pages when it is long.
    let x = M + iw + 18;
    let width = PAGE[0] - M - x;
    let y = top;
    here.forEach((m, n) => {
      const t = entryText(m, n + 1, s);
      const h = heightOf(t, width, fonts);
      if (y - h < M && y < top) {
        page = pdf.addPage(PAGE);
        text(page, `${s.page(i + 1)} · ${s.more}`, M, PAGE[1] - M, PAGE[0] - 2 * M, 13, MUTED);
        x = M;
        width = PAGE[0] - 2 * M;
        y = top;
      }
      text(page, t, x, y, width);
      y -= h + SIZE;
    });
  }
  return pdf.save({ useObjectStreams: true });
}
