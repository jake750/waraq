// The lines of the text as they are drawn, to number them. As in Word, the lines of tables, timelines
// and contents lists are not counted; an empty line is.

import type { EditorView } from "@tiptap/pm/view";

export type TextLine = { /** The text block's own start and end in the document. */ from: number; to: number; top: number; bottom: number };
type Box = { top: number; bottom: number };

/** Boxes of words, in reading order, as lines: a box that sits below the line so far starts another. */
export function groupLines(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (const b of boxes) {
    const now = out[out.length - 1];
    if (!now || (b.top + b.bottom) / 2 > now.bottom - 1) out.push({ top: b.top, bottom: b.bottom });
    else {
      now.top = Math.min(now.top, b.top);
      now.bottom = Math.max(now.bottom, b.bottom);
    }
  }
  return out;
}

function boxesOf(el: HTMLElement): Box[] {
  const out: Box[] = [];
  const range = document.createRange();
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0) out.push(r);
    } else if (n instanceof HTMLElement && !n.classList.contains("dc-gap")) {
      if (n.tagName === "IMG" || n.contentEditable === "false") {
        const r = n.getBoundingClientRect();
        if (r.width > 0) out.push(r);
      } else n.childNodes.forEach(walk);
    }
  };
  el.childNodes.forEach(walk);
  if (out.length) return out;
  const r = el.getBoundingClientRect();
  return [{ top: r.top, bottom: r.top + Math.min(r.height, parseFloat(getComputedStyle(el).lineHeight) || r.height) }];
}

const SKIP = new Set(["table", "timeline", "toc"]);
/** Every counted line, where it is on the screen. */
export function linesOf(view: EditorView): TextLine[] {
  const out: TextLine[] = [];
  view.state.doc.descendants((n, pos) => {
    if (SKIP.has(n.type.name)) return false;
    if (!n.isTextblock) return true;
    const el = view.nodeDOM(pos);
    if (el instanceof HTMLElement) for (const g of groupLines(boxesOf(el))) out.push({ from: pos + 1, to: pos + 1 + n.content.size, ...g });
    return false;
  });
  return out;
}

/** The number of each line, from the page (0, 1 …) it is on. */
export function numberLines(pages: number[], each: "all" | "page"): number[] {
  let n = 0;
  return pages.map((p, i) => (n = each === "page" && i && p !== pages[i - 1] ? 1 : n + 1));
}
