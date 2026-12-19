// What only a laid-out text knows, written into the file's HTML: how wide each tab is, and the number of
// each line. The text is opened once more out of sight, as wide as on paper, measured and closed.

import { Editor, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { letterDir } from "../text/side";
import { richExtensions, type Rich } from "../write/engine";
import type { PageSetup } from "../write/export";
import { settle } from "../write/review";
import { PX_MM } from "./docs";
import { linesOf, numberLines } from "./lines";
import { findPages, textRoom } from "./pages";
import { setTabRoom, TabStops, tabsOf } from "./tabs";

const TabMark = Node.create({
  name: "tabMark",
  group: "inline",
  inline: true,
  atom: true,
  marks: "_",
  addAttributes: () => ({ w: { default: 0, rendered: false } }),
  renderHTML: ({ node }) => ["span", { "data-tab": "", style: `padding-inline-start: ${node.attrs.w}px` }, "\t"],
});
const LineMark = Node.create({
  name: "lineMark",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ n: { default: 0, rendered: false }, h: { default: 0, rendered: false }, side: { default: "left", rendered: false } }),
  renderHTML: ({ node }) => ["span", { "data-ln": node.attrs.side, style: `line-height: ${node.attrs.h}px` }, String(node.attrs.n)],
});

/** Columns are the printer's own work: where their lines end is not known here. */
const numbered = (s: PageSetup) => !!s.lineNumbers && s.columns === 1;
const hasTab = (n: Rich): boolean => (n.type === "text" ? n.text!.includes("\t") : n.type !== "codeBlock" && !!n.content?.some(hasTab));
export const needsBake = (doc: Rich, setup: PageSetup, lines: boolean): boolean => (lines && numbered(setup)) || hasTab(doc);

/** `host`: the hidden sheet that looks as the page does. `drawn`: the file shows pages (PDF, pictures), so lines get numbers. */
export async function bakeHtml(doc: Rich, setup: PageSetup, host: HTMLElement, drawn: boolean): Promise<string> {
  const mount = document.createElement("div");
  host.append(mount);
  const editor = new Editor({ element: mount, extensions: [...richExtensions(), TabStops, TabMark, LineMark], content: doc, textDirection: "auto", editable: false, editorProps: { attributes: { class: "rt" } } });
  try {
    const { view, schema } = editor;
    if (drawn) settle(editor, null, true);
    const room = textRoom(setup);
    const k = setup.columns;
    if (k > 1) for (const w of ["base", "turned"] as const) room[w] = (room[w] - (k - 1) * 10 * PX_MM) / k;
    view.dom.style.width = `${room.base}px`;
    await document.fonts?.ready;
    await Promise.all([...view.dom.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    setTabRoom(editor, room);
    const put: { from: number; to: number; node: PMNode }[] = tabsOf(editor).map(({ pos, width }) => ({ from: pos, to: pos + 1, node: schema.nodes.tabMark.create({ w: width }, null, editor.state.doc.nodeAt(pos)?.marks) }));
    if (drawn && setup.lineNumbers && numbered(setup)) {
      const lines = linesOf(view);
      const breaks = findPages(view, setup, 1).breaks;
      // Where each line begins: the first place in its paragraph that is drawn as low as it is.
      const starts = lines.map((l, i) => {
        if (i && lines[i - 1].from === l.from) {
          let [a, b] = [l.from, l.to];
          while (a < b) {
            const m = (a + b) >> 1;
            const r = view.coordsAtPos(m, 1);
            if ((r.top + r.bottom) / 2 > l.top) b = m;
            else a = m + 1;
          }
          return a;
        }
        return l.from;
      });
      const side = letterDir(editor.state.doc.textContent.slice(0, 2000)) === "rtl" ? "right" : "left";
      let page = 0;
      const pages = starts.map((p) => {
        while (page < breaks.length && breaks[page].at <= p) page++;
        return page;
      });
      const numbers = numberLines(pages, setup.lineNumbers);
      lines.forEach((l, i) => {
        // After the line's first word: before it, the number would still belong to the line above.
        const end = lines[i + 1]?.from === l.from ? starts[i + 1] : l.to;
        const gap = editor.state.doc.textBetween(starts[i], end, undefined, "\ufffc").slice(1).search(/\s/);
        const at = gap < 0 ? end : starts[i] + 1 + gap;
        put.push({ from: at, to: at, node: schema.nodes.lineMark.create({ n: numbers[i], h: Math.round(l.bottom - l.top), side }) });
      });
    }
    const tr = editor.state.tr;
    // From the end, so the places still to fill do not move; a number goes before the tab at the same place.
    for (const p of put.sort((a, b) => b.from - a.from || b.to - a.to)) tr.replaceWith(p.from, p.to, p.node);
    view.dispatch(tr);
    return editor.getHTML();
  } finally {
    editor.destroy();
    mount.remove();
  }
}
