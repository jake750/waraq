// Find and replace in the page's own text. A PDF has no editable text, so each paragraph with a match
// becomes an "Edit text" box (the original glyphs taken off, the new words set like the page), and a
// paragraph that is already such a box has its words changed. Undo takes the whole replace back.
import type { PageLayout } from "../text/search";
import { newId, type Face, type Mark, type Rect, type Rgb } from "./marks";
import { faceOf, paragraphsOf, roomFor, type Paragraph } from "./paragraphs";
import { paragraphRtl } from "./bidi";
import { overlaps } from "./geometry";

export type ReplaceOpts = { matchCase: boolean; wholeWord: boolean };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with every `find` turned into `repl`, and how many there were. */
export function replaceText(text: string, find: string, repl: string, o: ReplaceOpts): { text: string; count: number } {
  if (!find) return { text, count: 0 };
  // A whole word has no letter, digit or Arabic mark right before or after it.
  const body = escapeRe(find);
  const re = new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}\\p{M}])${body}(?![\\p{L}\\p{N}\\p{M}])` : body, o.matchCase ? "gu" : "giu");
  let count = 0;
  const out = text.replace(re, () => {
    count++;
    return repl;
  });
  return { text: out, count };
}

/** What the browser gives for one page (see retext.ts). */
export type PageLook = { fontName(box: Rect): Promise<string>; colours(box: Rect): { ink: Rgb; paper: Rgb }; done(): void };
export type ReplaceDeps = { page(i: number): Promise<PageLook>; fitted(p: Paragraph, face: Face, bold: boolean): Promise<{ size: number; lh: number }> };
export type ReplaceResult = { add: Mark[]; update: { id: string; patch: Partial<Mark> }[]; count: number };

/** Every change for a "Replace all" across the document, without touching `marks`. */
export async function replaceAll(layouts: PageLayout[], marks: Mark[], find: string, repl: string, o: ReplaceOpts, deps: ReplaceDeps): Promise<ReplaceResult> {
  const res: ReplaceResult = { add: [], update: [], count: 0 };
  if (!find.trim()) return res;
  // Boxes already on the page (typed or made from the page's text) change their words.
  for (const m of marks) {
    if (m.kind !== "text" || m.invisible) continue;
    const r = replaceText(m.text, find, repl, o);
    if (!r.count) continue;
    res.update.push({ id: m.id, patch: { text: r.text } as Partial<Mark> });
    res.count += r.count;
  }
  for (let i = 0; i < layouts.length; i++) {
    const paras = paragraphsOf(layouts[i]);
    const hits = paras
      .map((p) => ({ p, r: replaceText(p.text, find, repl, o) }))
      .filter(({ p, r }) => r.count && !marks.some((m) => m.page === i && m.kind === "text" && m.cover?.some((c) => overlaps(c, p.lines[0]))));
    if (!hits.length) continue;
    const look = await deps.page(i);
    try {
      for (const { p, r } of hits) {
        const { face, bold } = faceOf(await look.fontName(p.box));
        const { size, lh } = await deps.fitted(p, face, bold);
        const { ink, paper } = look.colours(p.box);
        const room = roomFor(paras, p, paragraphRtl(p.text));
        res.add.push({ id: newId(), page: i, kind: "text", at: [room.x, p.at[1]], width: room.w, text: r.text, size, color: ink, align: p.align, lh, cover: p.lines, paper, face, bold });
        res.count += r.count;
      }
    } finally {
      look.done();
    }
  }
  return res;
}
