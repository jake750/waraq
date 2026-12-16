// The comments as a document to work from: plain text or a Word file, page by page, each comment
// with its kind (and its colour's meaning), the words it marks, what it says, its replies and state.
// A writer reads it beside their own draft; the summary PDF is for printing with page pictures.
import { commentsOf, entryText, type SummaryStrings } from "./summary";
import type { Mark } from "./marks";
import { paragraphRtl } from "./bidi";

export type ExportStrings = SummaryStrings;

/** The comments grouped by page, each as its lines (first line: "3. Highlight · Dialogue"). */
export function commentEntries(marks: Mark[], s: ExportStrings): { page: number; entries: string[][] }[] {
  const list = commentsOf(marks);
  const pages = [...new Set(list.map((m) => m.page))].sort((a, b) => a - b);
  return pages.map((page) => ({ page, entries: list.filter((m) => m.page === page).map((m, k) => entryText(m, k + 1, s).split("\n")) }));
}

/** The comments as plain text. */
export function commentsAsText(marks: Mark[], s: ExportStrings): string {
  const parts = [s.title, ""];
  for (const { page, entries } of commentEntries(marks, s)) {
    parts.push(s.page(page + 1), "");
    for (const e of entries) parts.push(...e, "");
  }
  return parts.join("\n").trimEnd() + "\n";
}

/** The comments as a Word document (.docx): headings per page, the marked words in grey, right to left where Arabic. */
export async function commentsAsDocx(marks: Mark[], s: ExportStrings): Promise<Uint8Array> {
  const { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
  const para = (text: string, opts: { bold?: boolean; color?: string; heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; after?: number } = {}) => {
    const rtl = paragraphRtl(text);
    return new Paragraph({
      bidirectional: rtl,
      alignment: rtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
      heading: opts.heading,
      spacing: { after: opts.after ?? 60 },
      children: [new TextRun({ text, bold: opts.bold, color: opts.color, rightToLeft: rtl })],
    });
  };
  const children = [para(s.title, { heading: HeadingLevel.TITLE, after: 240 })];
  for (const { page, entries } of commentEntries(marks, s)) {
    children.push(para(s.page(page + 1), { heading: HeadingLevel.HEADING_2, after: 120 }));
    for (const [head, ...rest] of entries) {
      children.push(para(head, { bold: true }));
      rest.forEach((line, i) => children.push(para(line, { color: line.startsWith("«") ? "666666" : undefined, after: i === rest.length - 1 ? 200 : 60 })));
    }
  }
  const doc = new Document({ creator: "Waraq", title: s.title, styles: { default: { document: { run: { font: "Arial" } } } }, sections: [{ children }] });
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
}
