// Tabs on the page. A tab is the character itself; how wide it is depends on the words around it and the
// paragraph's stops, so each paragraph that has one is laid out once, out of sight, and the tabs get
// the width found there.

import { Extension, type Editor } from "@tiptap/core";
import { DOMSerializer, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { nextStop, pointAt, readStops, tabWidth, type Stop } from "../write/stops";

/** The width of the text, upright pages and turned ones. */
export type Room = { base: number; turned: number };
type Store = { room: Room; version: number; redo(): void };

const inTab = /\t/;
const tabbed = new WeakMap<PMNode, boolean>();
const hasTab = (n: PMNode) => {
  let has = tabbed.get(n);
  if (has === undefined) tabbed.set(n, (has = n.isTextblock && n.type.name !== "codeBlock" && inTab.test(n.textContent)));
  return has;
};

/** Where the words of `el` from `after` up to `before` reach on the line `y` is on. */
function reach(el: Element, after: Element, before: Element | null, y: number, decimal: boolean): number {
  const r = document.createRange();
  r.setStartAfter(after);
  if (before) r.setEndBefore(before);
  else r.setEnd(el, el.childNodes.length);
  if (decimal) {
    let left = pointAt(r.toString());
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!(after.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) || after.contains(t)) continue;
      const len = t.textContent!.length;
      if (left <= len) {
        r.setEnd(t, left);
        break;
      }
      left -= len;
    }
  }
  let [a, b] = [Infinity, -Infinity];
  for (const q of r.getClientRects()) {
    if (q.top > y || q.bottom < y) continue;
    a = Math.min(a, q.left);
    b = Math.max(b, q.right);
  }
  return b > a ? b - a : 0;
}

/** Lays `el` (in `host`, which is as wide as the text) out and gives back the width of each of its tabs. */
export function layTabs(host: HTMLElement, el: HTMLElement, stops: Stop[], room: number): number[] {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let t = walk.nextNode(); t; t = walk.nextNode()) if (inTab.test(t.textContent!)) texts.push(t as Text);
  const tabs: HTMLElement[] = [];
  for (const t of texts) {
    const parts = t.data.split("\t");
    const all: Node[] = [];
    parts.forEach((p, i) => {
      if (i) {
        const s = document.createElement("span");
        s.className = "rt-tab";
        s.textContent = "\t";
        tabs.push(s);
        all.push(s);
      }
      if (p) all.push(document.createTextNode(p));
    });
    t.replaceWith(...all);
  }
  const rtl = getComputedStyle(el).direction === "rtl";
  const box = host.getBoundingClientRect();
  return tabs.map((s, i) => {
    const r = s.getBoundingClientRect();
    const x = rtl ? box.right - r.right : r.left - box.left;
    const stop = nextStop(x, stops, room);
    const w = tabWidth(x, stop, stop && stop.kind !== "s" ? reach(el, s, tabs[i + 1] ?? null, (r.top + r.bottom) / 2, stop.kind === "d") : 0);
    s.style.paddingInlineStart = `${w}px`;
    return w;
  });
}

const store = (e: Editor) => (e.storage as unknown as Record<string, Store>).tabStops;
/** Every tab of the text and how wide it is. */
export function tabsOf(editor: Editor): { pos: number; width: number }[] {
  const out: { pos: number; width: number }[] = [];
  eachTab(editor.state, editor.view, store(editor), new WeakMap(), (pos, width) => out.push({ pos, width }));
  return out;
}

type Kept = WeakMap<PMNode, { key: string; widths: number[] }>;
function eachTab(state: EditorState, view: EditorView | null, st: Store, kept: Kept, f: (pos: number, width: number) => void): void {
  const host = view?.dom.closest(".dc-editor")?.querySelector<HTMLElement>(".dc-measure > .rt") ?? null;
  state.doc.descendants((n, pos, parent) => {
    if (!n.isTextblock) return true;
    if (!hasTab(n)) return false;
    const turned = parent?.type.name === "turned";
    const room = turned ? st.room.turned : st.room.base;
    // In a list or a table the words have less room than the page; only the page's own edge is known here.
    const key = `${st.version}:${room}:${!!host}`;
    let k = kept.get(n);
    if (k?.key !== key) {
      let widths: number[] = [];
      if (host) {
        host.style.width = `${room}px`;
        const el = DOMSerializer.fromSchema(state.schema).serializeNode(n) as HTMLElement;
        if (!el.getAttribute("dir")) el.dir = "auto";
        host.replaceChildren(el);
        widths = layTabs(host, el, readStops(n.attrs.stops), room);
        host.replaceChildren();
      }
      kept.set(n, (k = { key, widths }));
    }
    let i = 0;
    n.forEach((c, off) => {
      if (c.isText) for (let j = 0; j < c.text!.length; j++) if (c.text![j] === "\t") f(pos + 1 + off + j, k!.widths[i++] ?? 0);
    });
    return false;
  });
}

export const TabStops = Extension.create<object, Store>({
  name: "tabStops",
  addStorage: () => ({ room: { base: 642, turned: 971 }, version: 0, redo: () => {} }),
  addProseMirrorPlugins() {
    const { storage } = this;
    let view: EditorView | null = null;
    const kept: Kept = new WeakMap();
    let last: { doc: PMNode; version: number; set: DecorationSet } | null = null;
    return [
      new Plugin({
        props: {
          decorations: (state) => {
            if (last?.doc === state.doc && last.version === storage.version) return last.set;
            const list: Decoration[] = [];
            eachTab(state, view, storage, kept, (pos, w) => list.push(Decoration.inline(pos, pos + 1, { class: "rt-tab", style: `padding-inline-start: ${w}px` })));
            const set = list.length ? DecorationSet.create(state.doc, list) : DecorationSet.empty;
            last = { doc: state.doc, version: storage.version, set };
            return set;
          },
        },
        view: (v) => {
          view = v;
          storage.redo = () => {
            storage.version++;
            if (view && !view.isDestroyed) view.dispatch(view.state.tr.setMeta("addToHistory", false));
          };
          // A font that comes later is wider or narrower than the one measured with.
          void document.fonts?.ready.then(() => inTab.test(v.isDestroyed ? "" : v.state.doc.textContent) && storage.redo());
          return { destroy: () => void (view = null) };
        },
      }),
    ];
  },
});

/** Tells the tabs how wide the text is, or (same room) that its looks have changed. */
export function setTabRoom(editor: Editor, room: Room): void {
  const st = store(editor);
  if (!st) return;
  st.room = room;
  st.redo();
}
