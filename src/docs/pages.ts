// Pages while writing. The text is one long run; where a page ends, an empty space as tall as the
// foot of that page, the desk and the head of the next is put into it: between blocks, list items and
// table rows, and between the lines of a paragraph. The paper itself is drawn behind (PageSheets.tsx).

import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { PageSetup } from "../write/export";
import { PAPER_MM } from "../convert/paper";
import { breakRuns, PX_MM, type Break, type Unit } from "./docs";
import { linesOf, numberLines } from "./lines";
import { footnotesOf } from "../write/blocks";
import { changedBlocks } from "../write/perBlock";

const KEY = new PluginKey<{ set: DecorationSet }>("pages");
/** The desk showing between two pages. */
export const DESK = 12;

export function pageBox(s: Pick<PageSetup, "size" | "landscape" | "margins">, turned = false) {
  const [a, b] = PAPER_MM[s.size];
  const [w, h] = (s.landscape !== turned ? [b, a] : [a, b]).map((v) => v * PX_MM);
  const [top, right, bottom, left] = s.margins.map((v) => v * PX_MM);
  return { w, h, top, right, bottom, left, text: Math.max(120, h - top - bottom) };
}

/** A sheet of paper: how far down it is, and its size (pixels at 100 %). */
export type Paper = { top: number; w: number; h: number; turned: boolean };
export function papersOf(setup: PageSetup, turned: boolean[]): Paper[] {
  let top = 0;
  return turned.map((t) => {
    const { w, h } = pageBox(setup, t);
    const p = { top, w, h, turned: t };
    top += h + DESK;
    return p;
  });
}
/** How wide the text is on upright pages (those that lie as the setup says) and on turned ones. */
export const textRoom = (setup: PageSetup) => {
  const [a, b] = [pageBox(setup), pageBox(setup, true)];
  return { base: a.w - a.left - a.right, turned: b.w - b.left - b.right };
};

/** The margin that shows on one side of a block: its own, or that of the first (last) thing in it. */
function edgeMargin(el: Element, side: "Top" | "Bottom"): number {
  let m = 0;
  for (let e: Element | null = el; e; e = side === "Top" ? e.firstElementChild : e.lastElementChild) {
    const s = getComputedStyle(e);
    if (!/^(block|list-item)$/.test(s.display) || s.float !== "none") break;
    m = Math.max(m, parseFloat(s[`margin${side}`]) || 0);
    if (parseFloat(s[`padding${side}`]) || parseFloat(s[`border${side}Width`])) break;
    if (e.matches("p,h1,h2,h3,h4,h5,h6,pre,hr,table")) break;
  }
  return m;
}

function gapEl(height: number, up: number, down: number, kind: "line" | "row" | "block", cols: number, head: Element | null): HTMLElement {
  const el = document.createElement(kind === "line" ? "span" : kind === "row" ? "tr" : "div");
  el.className = "dc-gap";
  el.contentEditable = "false";
  if (kind === "row") {
    const td = document.createElement("td");
    td.colSpan = cols;
    const room = document.createElement("div");
    room.style.height = `${height}px`;
    td.append(room);
    if (head) {
      // The heading row again, drawn only: the one that is written stays on the first page.
      const copy = document.createElement("table");
      const cols = head.closest("table")?.querySelector("colgroup");
      const body = document.createElement("tbody");
      body.append(head.cloneNode(true));
      copy.append(...(cols ? [cols.cloneNode(true)] : []), body);
      td.append(copy);
    }
    el.append(td);
  } else {
    el.style.height = `${height}px`;
    // The margins around it were between the two blocks; a page's edge is in their place.
    el.style.marginTop = `${-up}px`;
    el.style.marginBottom = `${-down}px`;
  }
  return el;
}

/** The row a table repeats on every page: its first, when all its cells are headings. */
const headRow = (table: PMNode): PMNode | null => {
  const row = table.type.name === "table" && table.childCount > 1 ? table.firstChild! : null;
  let all = !!row;
  row?.forEach((c) => void ((c.type.name !== "tableHeader" || c.attrs.rowspan > 1) && (all = false)));
  return all ? row : null;
};
const SPLIT = new Set(["bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "timeline"]);

/** The document as units to lay out, measured with the pages' own gaps taken away. `k`: how much it is zoomed. */
function unitsOf(view: EditorView, k: number, heights?: WeakMap<PMNode, number>): Unit[] {
  const box = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { top: r.top / k, bottom: r.bottom / k };
  };
  const lines = (node: PMNode, pos: number, el: HTMLElement, top: number, bottom: number): Unit["line"] => {
    const [from, to] = [pos + 1, pos + 1 + node.content.size];
    if (to - from < 2) return undefined;
    // Asked for only by a paragraph that does not fit its page: reading it for every one is slow.
    let lh = 0;
    const at = (p: number) => {
      let r = view.coordsAtPos(p, 1);
      if (!r.top && !r.bottom) r = view.coordsAtPos(Math.min(to, p + 1), -1);
      const mid = (r.top + r.bottom) / 2 / k;
      const half = Math.max(lh, (r.bottom - r.top) / k) / 2;
      return { top: mid - half, bottom: mid + half };
    };
    const first = (end: number): number | null => {
      let [a, b] = [from, to];
      // Letters do not sit in the very middle of their line: the last line ends where the paragraph does.
      const off = bottom - at(b).bottom;
      const limit = end - (Math.abs(off) < lh / 4 ? off : 0);
      if (at(b).bottom <= limit + 0.5) return null;
      while (a < b) {
        const m = (a + b) >> 1;
        if (at(m).bottom > limit + 0.5) b = m;
        else a = m + 1;
      }
      return a;
    };
    return (limit) => {
      if (!lh) {
        const s = getComputedStyle(el);
        lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4;
      }
      let p = first(limit);
      if (p === null) return null;
      // At least two lines stay, and two go when there are that many: a paragraph of three is
      // divided in two and one, as print engines do.
      if (bottom - at(p).top < lh * 1.6 && bottom - top > lh * 3.5) p = first(limit - lh);
      if (p === null) return null;
      const y = at(p).top;
      return y - top < lh * 1.6 ? null : { y, at: p };
    };
  };
  const unit = (node: PMNode, pos: number): Unit | null => {
    const el = view.nodeDOM(pos);
    if (!(el instanceof HTMLElement)) return null;
    const u: Unit = { ...box(el), at: pos };
    heights?.set(node, u.bottom - u.top);
    if (node.attrs.newPage) u.fresh = true;
    if (node.attrs.keepNext || node.type.name === "heading" || node.attrs.role === "title") u.keep = true;
    if (node.type.name === "paragraph") u.line = lines(node, pos, el, u.top, u.bottom);
    else if (node.type.name === "table") {
      u.kids = () => list(node, pos);
      const row = headRow(node);
      const el = row && view.nodeDOM(pos + 1);
      if (el instanceof HTMLElement) u.head = box(el).bottom - box(el).top;
    }
    else if (node.type.name === "turned") {
      u.turned = true;
      u.kids = () => list(node, pos);
    } else if (SPLIT.has(node.type.name)) u.kids = () => list(node, pos);
    return u;
  };
  const list = (parent: PMNode, pos: number): Unit[] => {
    const out: Unit[] = [];
    let fresh = false;
    parent.forEach((n, off, i) => {
      const u = unit(n, pos + 1 + off);
      if (!u) return;
      // A heading row never stays behind on its own.
      if (!i && headRow(parent)) u.keep = true;
      if (fresh) u.fresh = true;
      fresh = n.type.name === "pageBreak";
      out.push(u);
    });
    return out;
  };
  return list(view.state.doc, -1);
}

/**
 * Whether `now` lies on its pages just as `was` did: all that changed is the words of one paragraph (or
 * heading) that is still as tall as `heights` says, with no page ending inside it.
 */
function samePlace(view: EditorView, was: PMNode, now: PMNode, heights: WeakMap<PMNode, number>, k: number): boolean {
  const { from, endA, endB } = changedBlocks(was, now);
  if (from === endA && from === endB) return true;
  if (endA !== from + 1 || endB !== from + 1) return false;
  const [a, b] = [was.child(from), now.child(from)];
  const tall = heights.get(a);
  if (!a.isTextblock || tall === undefined || !a.sameMarkup(b)) return false;
  if (footnotesOf(was).map((n) => n.text).join("\0") !== footnotesOf(now).map((n) => n.text).join("\0")) return false;
  let pos = 0;
  for (let i = 0; i < from; i++) pos += now.child(i).nodeSize;
  const el = view.nodeDOM(pos);
  if (!(el instanceof HTMLElement) || el.querySelector(".dc-gap")) return false;
  if (Math.abs(el.getBoundingClientRect().height / k - tall) > 0.5) return false;
  heights.set(b, tall);
  return true;
}

/** Where the pages of a text end. `k`: how much it is zoomed. */
export const findPages = (view: EditorView, setup: PageSetup, k: number, heights?: WeakMap<PMNode, number>) => breakRuns(unitsOf(view, k, heights), { base: pageBox(setup).text, turned: pageBox(setup, true).text });

/** What a text takes: for each page whether it is turned, and (when they show) the lines' numbers with how far down each is. */
export type Laid = { papers: boolean[]; lines: [number, number][] };
export const Pages = Extension.create<{ onPages(l: Laid): void }, { setup: PageSetup | null; redo(): void }>({
  name: "pages",
  addOptions: () => ({ onPages: () => {} }),
  addStorage: () => ({ setup: null, redo: () => {} }),
  addProseMirrorPlugins() {
    const { options, storage } = this;
    return [
      new Plugin({
        key: KEY,
        state: {
          init: () => ({ set: DecorationSet.empty }),
          apply: (tr, old) => (tr.getMeta(KEY) as { set: DecorationSet } | undefined) ?? (tr.docChanged ? { set: old.set.map(tr.mapping, tr.doc) } : old),
        },
        props: { decorations: (s) => KEY.getState(s)?.set },
        view(view) {
          let timer = 0;
          let shown = "";
          let told = "";
          let cost = 0;
          let since = 0;
          // The text as it was when its pages were last right, and how tall its blocks were.
          let sure: PMNode | null = null;
          const heights = new WeakMap<PMNode, number>();
          const put = (set: DecorationSet) => view.dispatch(view.state.tr.setMeta(KEY, { set }).setMeta("addToHistory", false));
          const gap = (b: Break, setup: PageSetup): [string, Decoration] => {
            const box = pageBox(setup);
            const $at = view.state.doc.resolve(b.at);
            const row = !b.line && $at.parent.type.name === "table";
            const [up, down] = b.line || row ? [0, 0] : [edgeMargin(view.nodeDOM($at.posAtIndex($at.index() - 1)) as Element, "Bottom"), edgeMargin(view.nodeDOM(b.at) as Element, "Top")];
            let cols = 1;
            if (row) {
              cols = 0;
              $at.parent.firstChild?.forEach((c) => void (cols += c.attrs.colspan ?? 1));
            }
            const h = Math.round((Math.max(0, b.limit - b.end) + box.bottom + DESK + box.top) * 100) / 100;
            const kind = b.line ? "line" : row ? "row" : "block";
            const head = row && b.head ? (view.nodeDOM($at.start()) as Element | null) : null;
            const key = `${kind}:${h}:${up}:${down}:${cols}:${head?.textContent ?? ""}`;
            return [`${b.at}:${key}`, Decoration.widget(b.at, () => gapEl(h, up, down, kind, cols, head), { side: -1, key, ignoreSelection: true })];
          };
          const measure = () => {
            timer = 0;
            const setup = storage.setup;
            if (view.isDestroyed) return;
            if (view.composing) return later();
            if (!setup) {
              if (shown) put(DecorationSet.empty);
              shown = "";
              return;
            }
            const sheet = view.dom.closest<HTMLElement>(".dc-sheet");
            const scroll = view.dom.closest<HTMLElement>(".dc-desk-scroll");
            if (!sheet || !view.dom.offsetWidth) return;
            const began = performance.now();
            const k = view.dom.getBoundingClientRect().width / view.dom.offsetWidth || 1;
            if (sure && samePlace(view, sure, view.state.doc, heights, k)) return void (sure = view.state.doc);
            const top = scroll?.scrollTop ?? 0;
            sheet.dataset.measure = "";
            let found: ReturnType<typeof breakRuns>;
            let gaps: [string, Decoration][];
            try {
              // The page may be drawn zoomed: sizes are read back to what they are at 100 %.
              found = findPages(view, setup, k, heights);
              gaps = found.breaks.map((b) => gap(b, setup));
            } finally {
              delete sheet.dataset.measure;
              if (scroll && scroll.scrollTop !== top) scroll.scrollTop = top;
            }
            // The footnotes are listed under the last line, on pages of their own when it has no room left.
            const key = gaps.map((g) => g[0]).join("|") || "-";
            if (key !== shown) {
              shown = key;
              put(DecorationSet.create(view.state.doc, gaps.map((g) => g[1])));
            }
            const notes = view.dom.querySelector<HTMLElement>(":scope > .rt-notes");
            const turned = [...found.papers];
            const end = notes ? notes.offsetTop + notes.offsetHeight + pageBox(setup).bottom - 1 : 0;
            for (let p = papersOf(setup, turned).at(-1)!; p.top + p.h < end && turned.length < 5000; p = papersOf(setup, turned).at(-1)!) turned.push(p.turned);
            let lines: Laid["lines"] = [];
            if (setup.lineNumbers) {
              const y0 = sheet.getBoundingClientRect().top;
              const mids = linesOf(view).map((l) => ((l.top + l.bottom) / 2 - y0) / k);
              const papers = papersOf(setup, turned);
              let page = 0;
              const on = mids.map((y) => {
                while (page < papers.length - 1 && y > papers[page].top + papers[page].h) page++;
                return page;
              });
              const n = numberLines(on, setup.lineNumbers);
              lines = mids.map((y, i) => [Math.round(y), n[i]]);
            }
            const said = JSON.stringify([turned, lines]);
            if (said !== told) options.onPages({ papers: turned, lines });
            told = said;
            sure = view.state.doc;
            cost = performance.now() - began;
          };
          const later = () => {
            // A long document waits for a pause in the typing (but not for ever), so typing in it stays quick.
            const now = performance.now();
            if (!timer) since = now;
            clearTimeout(timer);
            timer = window.setTimeout(measure, Math.max(0, Math.min(40 + Math.min(260, cost * 2), since + 40 + Math.min(1500, cost * 10) - now)));
          };
          /** Something other than the words changed: everything is measured again. */
          const again = () => {
            sure = null;
            later();
          };
          storage.redo = again;
          later();
          // Pictures and fonts that finish loading move what follows them.
          view.dom.addEventListener("load", again, true);
          void document.fonts?.ready.then(again);
          return {
            update: (_, before) => void (before.doc !== view.state.doc && later()),
            destroy: () => {
              clearTimeout(timer);
              view.dom.removeEventListener("load", again, true);
            },
          };
        },
      }),
    ];
  },
});

/** Shows pages of this setup (null: one long sheet with no page edges). */
export function setPages(editor: Editor, setup: PageSetup | null): void {
  const st = (editor.storage as unknown as Record<string, { setup: PageSetup | null; redo(): void }>).pages;
  if (!st) return;
  st.setup = setup;
  st.redo();
}
