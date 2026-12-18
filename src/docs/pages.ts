// Page edges shown while writing: the blocks are measured as they lie, and a gap (the end of one
// page, the desk, the top of the next) is put before each block that starts a page. The printed file
// breaks inside long paragraphs too, so edges here are a close guide, not the last word.

import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { PageSetup } from "../write/export";
import { PAPER_MM } from "../convert/fromHtml";
import { paginate, PX_MM, type Block } from "./docs";

const KEY = new PluginKey<{ set: DecorationSet }>("pages");
/** The desk showing between two pages. */
export const DESK = 24;

export function pageBox(s: Pick<PageSetup, "size" | "landscape" | "margins">) {
  const [a, b] = PAPER_MM[s.size];
  const [w, h] = (s.landscape ? [b, a] : [a, b]).map((v) => v * PX_MM);
  const [top, right, bottom, left] = s.margins.map((v) => v * PX_MM);
  return { w, h, top, right, bottom, left, text: Math.max(120, h - top - bottom) };
}

function gapEl(rest: number, page: number, s: PageSetup, mb: number, mt: number): HTMLElement {
  const b = pageBox(s);
  const el = document.createElement("div");
  el.className = "dc-gap";
  el.contentEditable = "false";
  el.style.height = `${rest + b.bottom + DESK + b.top}px`;
  // The margins of the blocks around it are part of the page, not of the gap.
  el.style.marginTop = `${-mb}px`;
  el.style.marginBottom = `${-mt}px`;
  el.style.marginLeft = `${-b.left}px`;
  el.style.marginRight = `${-b.right}px`;
  el.style.setProperty("--foot", `${b.bottom}px`);
  el.style.setProperty("--head", `${b.top}px`);
  const edge = (cls: string, parts: string[]) => {
    const d = document.createElement("div");
    d.className = cls;
    for (const p of parts) d.append(Object.assign(document.createElement("span"), { textContent: p, dir: "auto" }));
    return d;
  };
  const quiet = s.skipFirst && page === 1;
  el.append(edge("dc-foot", quiet ? [] : [s.footer, s.numbers === "none" ? "" : String(page)].filter(Boolean)), edge("dc-desk", []), edge("dc-headline", s.header ? [s.header] : []));
  return el;
}

export type PageInfo = { pages: number };
export const Pages = Extension.create<{ onPages(p: PageInfo): void }, { setup: PageSetup | null; redo(): void }>({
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
          const measure = () => {
            timer = 0;
            const setup = storage.setup;
            if (view.isDestroyed || view.composing) return void later();
            if (!setup) {
              if (shown) view.dispatch(view.state.tr.setMeta(KEY, { set: DecorationSet.empty }).setMeta("addToHistory", false));
              shown = "";
              view.dom.style.minHeight = "";
              return;
            }
            const box = pageBox(setup);
            // The page may be drawn zoomed: sizes are read back to what they are at 100 %.
            const k = view.dom.getBoundingClientRect().width / view.dom.offsetWidth || 1;
            const els: HTMLElement[] = [];
            const blocks: Block[] = [];
            const at: number[] = [];
            view.state.doc.forEach((node, pos) => {
              const el = view.nodeDOM(pos);
              if (!(el instanceof HTMLElement)) return;
              const s = getComputedStyle(el);
              els.push(el);
              at.push(pos);
              blocks.push({ h: el.getBoundingClientRect().height / k, mt: parseFloat(s.marginTop) || 0, mb: parseFloat(s.marginBottom) || 0, breaks: node.type.name === "pageBreak" });
            });
            if (!blocks.length || !view.dom.offsetWidth) return;
            const { gaps, pages, rest: free } = paginate(blocks, box.text);
            // The footnotes are listed under the last line, inside the room left on that page.
            const notes = view.dom.querySelector<HTMLElement>(":scope > .rt-notes");
            const rest = Math.max(0, free - (notes ? notes.offsetHeight + parseFloat(getComputedStyle(notes).marginTop) : 0));
            const key = JSON.stringify([gaps.map((g) => [at[g.before], Math.round(g.rest), g.page]), setup]);
            view.dom.style.setProperty("--last", `${Math.round(rest)}px`);
            options.onPages({ pages });
            if (key === shown) return;
            shown = key;
            const decos = gaps.map((g) => Decoration.widget(at[g.before], () => gapEl(g.rest, g.page, setup, blocks[g.before - 1].mb, blocks[g.before].mt), { side: -1, key: `${g.page}:${Math.round(g.rest)}:${JSON.stringify(setup.margins)}:${setup.header}${setup.footer}${setup.numbers}`, ignoreSelection: true }));
            view.dispatch(view.state.tr.setMeta(KEY, { set: DecorationSet.create(view.state.doc, decos) }).setMeta("addToHistory", false));
          };
          const later = () => {
            if (!timer) timer = window.setTimeout(measure, 180);
          };
          storage.redo = later;
          later();
          // Pictures and fonts that finish loading move what follows them.
          view.dom.addEventListener("load", later, true);
          void document.fonts?.ready.then(later);
          return {
            update: (_, before) => void (before.doc !== view.state.doc && later()),
            destroy: () => {
              clearTimeout(timer);
              view.dom.removeEventListener("load", later, true);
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
